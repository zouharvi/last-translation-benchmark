import asyncio
import datetime
import os
import sqlite3
import tempfile
import time
import tomllib
import urllib.parse
import zlib
from contextlib import closing
from functools import wraps
from pathlib import Path
from typing import Any

for config_file in ["config.toml", "config.template.toml"]:
    if os.path.exists(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + "/" + config_file
    ):
        break
else:
    raise FileNotFoundError("No config file found.")

with open(config_file, "rb") as f:
    config_data: dict[str, Any] = tomllib.load(f)

def is_doomlooped_entropy(text: str, threshold: float = 0.03) -> float:
    if not text:
        return 1.0
    raw_bytes = text.encode('utf-8')
    entropy = len(zlib.compress(raw_bytes)) / len(raw_bytes)
    if entropy < threshold:
        print(f"WARNING: doomlooping detected {entropy:.4f} for: {text[:50]}...")
        return True
    return False


def get_config(key: str, default: Any = "") -> Any:
    out = config_data.get(key) or os.getenv(key, default)
    if out is None or out == default or not out:
        print("WARNING: Config key", key, "is not set. Using default:", default)
    return out

def log(message: str) -> None:
    print(f"[{time.strftime("%Y-%m-%d %H:%M")}] {message}", flush=True)


def retry_async(times: int, delay: float = 1.0):
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            for attempt in range(times):
                try:
                    return await func(*args, **kwargs)
                except Exception as e:
                    if attempt == times - 1:
                        raise
                    log(f"Attempt {attempt + 1} failed for {func.__name__}: {e}. Retrying...")
                    await asyncio.sleep(delay)
        return wrapper
    return decorator


CONTRIBUTOR_QUOTA_DEFAULT = get_config("CONTRIBUTOR_QUOTA_DEFAULT")
DB_PATH = get_config("DB_PATH")
DB_CACHE_PATH = get_config("DB_CACHE_PATH")
EMAIL_SENDER = get_config("EMAIL_SENDER", "")
EMAIL_PASSWORD = get_config("EMAIL_PASSWORD", "")
EMAIL_SMTP_SERVER_PORT = get_config("EMAIL_SMTP_SERVER_PORT", None)


def backup_database(db_path: str, backup_path: str) -> None:
    """Write a standalone snapshot of the committed database, including its WAL."""
    # Keep the temporary database on the same filesystem for atomic replacement.
    fd, temporary_path = tempfile.mkstemp(
        prefix=".db-backup-", suffix=".sqlite", dir=os.path.dirname(backup_path) or "."
    )
    try:
        os.close(fd)
        # Read-only mode also prevents silently creating an empty missing source.
        source_uri = Path(db_path).resolve().as_uri() + "?mode=ro"
        with closing(sqlite3.connect(source_uri, uri=True)) as source:
            with closing(sqlite3.connect(temporary_path)) as destination:
                source.backup(destination)
                # Ensure the published snapshot does not depend on a WAL sidecar.
                if destination.execute("PRAGMA journal_mode=DELETE").fetchone() != ("delete",):
                    raise sqlite3.OperationalError("Could not finalize standalone backup")

        os.replace(temporary_path, backup_path)
    finally:
        for suffix in ("", "-journal", "-wal", "-shm"):
            Path(temporary_path + suffix).unlink(missing_ok=True)


async def schedule_weekly_backup() -> None:
    while True:
        try:
            now = datetime.datetime.now(datetime.UTC).astimezone()
            target = now.replace(hour=8, minute=0, second=0, microsecond=0)
            if target <= now:
                target += datetime.timedelta(days=1)
            while target.weekday() != 0:
                target += datetime.timedelta(days=1)
            delay = (target - now).total_seconds()
            log(f"Next database backup scheduled in {(target-now).total_seconds() / 3600:.1f} hours at {target.strftime('%Y-%m-%d %H:%M')}")

            await asyncio.sleep(delay)
            
            backup_dir = os.path.join(os.path.dirname(DB_PATH), "backups")
            os.makedirs(backup_dir, exist_ok=True)
            timestamp = datetime.datetime.now(datetime.UTC).astimezone().strftime("%Y-%m-%d_%H:%M")
            backup_filename = f"db_{timestamp}.sqlite"
            backup_path = os.path.join(backup_dir, backup_filename)
            
            await asyncio.to_thread(backup_database, DB_PATH, backup_path)
            log(f"Database backup created at {backup_path}")
        except asyncio.CancelledError:
            raise
        except (OSError, RuntimeError, ValueError, sqlite3.Error) as e:
            log(f"Error in backup schedule loop: {e}")
            await asyncio.sleep(60)


async def send_email(to_email: str, subject: str, body: str, headers: dict[str, str] | None = None, user_obj: dict | None = None, unsubscribe_footer: bool = True) -> bool:
    """Sends an email asynchronously using the SMTP configuration from config.toml."""

    if not to_email:
        return False

    if user_obj:
        host_public = os.getenv("HOST_PUBLIC") or ""
        host_url = host_public.rstrip('/')
        unsubscribe_link = f"{host_url}/api/unsubscribe?user={urllib.parse.quote(str(user_obj['username']))}&token={user_obj['magic_token']}"
        if unsubscribe_footer:
            body += f"\n\n---\nTo unsubscribe from these updates, click here:\n{unsubscribe_link}\n"
        if headers is None:
            headers = {}
        headers["List-Unsubscribe"] = f"<{unsubscribe_link}>"
        
    def _send() -> bool:
        import smtplib
        from email.header import Header
        from email.mime.text import MIMEText
        from email.utils import formatdate, make_msgid
        log(f"Sending email to: {to_email}\nSubject: {subject}\n\n{body}\n{'-'*40}\n")

        if not EMAIL_SENDER or not EMAIL_PASSWORD or not EMAIL_SMTP_SERVER_PORT:
            log("Email configuration is missing (EMAIL_SENDER, EMAIL_PASSWORD, or EMAIL_SMTP_SERVER_PORT).")
            return False

        # Parse SMTP host and port
        try:
            host, port_str = EMAIL_SMTP_SERVER_PORT.split(":")
            port = int(port_str)
        except (ValueError, AttributeError):
            log("Invalid email server configuration (EMAIL_SMTP_SERVER_PORT).")
            return False
        
        # Create message
        msg = MIMEText(body, "plain", "utf-8")
        msg["Subject"] = Header(subject, "utf-8") # type: ignore
        msg["From"] = EMAIL_SENDER
        msg["To"] = to_email
        
        if headers:
            for k, v in headers.items():
                msg[k] = v

        # Extract domain for Message-ID
        domain = EMAIL_SENDER.split("@")[-1] if "@" in EMAIL_SENDER else "localhost"
        msg["Message-ID"] = make_msgid(domain=domain)
        msg["Date"] = formatdate(localtime=True)

        try:
            server = smtplib.SMTP(host, port, timeout=10)
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(EMAIL_SENDER, EMAIL_PASSWORD)
            server.sendmail(EMAIL_SENDER, [to_email], msg.as_string())
            server.quit()
            return True
        except (smtplib.SMTPException, OSError) as e:
            log(f"Failed to send email: {e}")
            return False

    success = await asyncio.to_thread(_send)
    if success:
        from .db import save_sent_email
        await save_sent_email(to_email, subject, body, datetime.datetime.now(datetime.UTC).astimezone().isoformat())
    return success

async def schedule_daily_notifications() -> None:
    from .db import get_user_by_id, get_users, save_user
    while True:
        try:
            now = datetime.datetime.now(datetime.UTC).astimezone()
            target = now.replace(hour=8, minute=0, second=0, microsecond=0)
            if target <= now:
                target += datetime.timedelta(days=1)
            delay = (target - now).total_seconds()
            log(f"Next daily notifications scheduled in {(target-now).total_seconds() / 3600:.1f} hours at {target.strftime('%Y-%m-%d %H:%M')}")
            await asyncio.sleep(delay)
            
            host_url = (os.getenv("HOST_PUBLIC") or "").rstrip("/")

            users = await get_users()
            emails_sent = 0
            for u in users:
                if not u["notification_consent"]:
                    continue
                unread = [n for n in u["notifications"] if n["status"] == "unread"]
                if not unread:
                    continue
                
                accepted = [n for n in unread if n["type"] == "accepted"]
                returned = [n for n in unread if n["type"] in ("returned", "commented")]

                email_body = f"Hello {u['name']},\n\nYou have {len(unread)} unread notifications regarding your submissions on the Last Translation Benchmark:\n\n"
                
                if accepted:
                    email_body += "Accepted submissions:\n"
                    for n in accepted:
                        email_body += f"- {n['type']} ({n['created']}) {n['content']}\n"
                    email_body += "\n"
                    
                if returned:
                    email_body += "Returned/commented submissions, please update and resubmit:\n"
                    for n in returned:
                        email_body += f"- {n['type']} ({n['created']}) {n['content']}\n"
                    email_body += "\n"
                
                email_body += f"View the submissions here: {host_url}\n"
                email_body += "\nBest regards, the LTB Team"
                
                if await send_email(
                    to_email=u["email"],
                    subject="Last Translation Benchmark - Notifications",
                    body=email_body,
                    user_obj=u
                ):
                    emails_sent += 1
                    fresh_u = await get_user_by_id(u["id"])
                    if not fresh_u:
                        continue
                    sent_dates = {x["created"] for x in unread}
                    for n in fresh_u["notifications"]:
                        if n["created"] in sent_dates and n["status"] == "unread":
                            n["status"] = "emailed"
                    await save_user(fresh_u)
            log(f"Daily notifications sent to {emails_sent} users.")
                    
        except asyncio.CancelledError:
            raise
        except (OSError, RuntimeError, ValueError, KeyError) as e:
            log(f"Error in notifications schedule loop: {e}")
            await asyncio.sleep(60)


def simple_lang(x: str) -> str:
    if not x:
        return ""
    return x.split("(")[0].split(",")[0].strip()

def join_english(v) -> str:
    """Joins a list of strings into a human-readable English list."""
    if not v:
        return ""
    if len(v) == 1:
        return v[0]
    return f"{', '.join(v[:-1])} and {v[-1]}"


def save_compact_json(data: Any, path: str) -> None:
    from compact_json import Formatter
    # max_inline_length controls the maximum character width for one-line arrays
    formatter = Formatter(
        indent_spaces=2,
        max_inline_length=200,
        ensure_ascii=False
    )
    with open(path, "w", encoding="utf-8") as f:
        f.write(formatter.serialize(data)) # type: ignore


def permissive_strptime(date_str: str) -> datetime.datetime:
    for f in ["%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"]:
        try:
            return datetime.datetime.strptime(date_str, f).astimezone(datetime.UTC)
        except ValueError:
            continue
    raise ValueError(f"Unable to parse date string: {date_str}")


def get_prompt_verify(source_text: str, translation: str, rule: str, source_media: str | None) -> str:
    if not source_text and source_media:
        source_text = "(attached)"
    prompt = f"Your goal is to verify whether a translation fulfills a criterion.\n\nCriterion: {rule}\n\nInput: {source_text}\n\nTranslation to verify: {translation}\n\nOutput only pass or fail and nothing else."
    
    if source_media:
        mime = source_media.split(",")[0]
        context_type = "audio" if "audio" in mime else ("video" if "video" in mime else "image")
        prompt += f"\n\nUse the provided {context_type} as additional context."
        
    return prompt


def get_prompt_judge(source_text: str, translation: str, source_media: str | None) -> str:
    if not source_text and source_media:
        source_text = "(attached)"
    prompt = f"Your goal is to evaluate the quality of a translation. Translation quality is evaluated as follows:\n\n85-100% (Very Good): Complete meaning transfer; perfectly natural; no or minimal proofreading.\n65-80% (Good): Near complete transfer, minor inaccuracies; mostly natural, minor awkwardness; needs light proofreading.\n45-60% (Acceptable): Main ideas conveyed, noticeable inaccuracies or omissions; uneven naturalness, awkward phrasing; usable only after substantial revision.\n25-40% (Borderline): Partial transfer; frequent misinterpretation or omission confusing the message; often unnatural; requires major rewrite.\n0-20% (Not acceptable): Violation of meaning; large portions mistranslated, missing, or incoherent; unusable without complete retranslation.\n\nInput: {source_text}\n\nTranslation to evaluate: {translation}\n\nOutput a single number between 0 and 100, representing the quality of the translation, and nothing else."

    if source_media:
        mime = source_media.split(",")[0]
        context_type = "audio" if "audio" in mime else ("video" if "video" in mime else "image")
        prompt += f"\n\nUse the provided {context_type} as additional context."

    return prompt