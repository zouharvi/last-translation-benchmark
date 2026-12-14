import asyncio
import os
import random
import urllib.parse

from last_translation_benchmark.db import _open_db, get_submissions, get_users
from last_translation_benchmark.utils import send_email

os.environ["HOST_PUBLIC"] = "https://last-translation-benchmark.vilda.net"

SUBJECT = "Last Translation Benchmark - Finalizing"

RETURNED_SECTION_TEMPLATE = """You have made submissions to the Last Translation Benchmark that have been returned for revisions.
Please review the feedback left by our reviewers, update your submissions, and submit them again (10 accepted submissions are required for contributors) or delete them.

{ex_text}

Ideally please complete this within two weeks. 
"""

BODY_TEMPLATE = """Dear {name},

{returned_section}We are {also}excited that the Last Translation Benchmark article is now under review and we would be happy if you were included.
In the meanwhile we're continuously updating the preprint https://arxiv.org/abs/2609.04173.

We are also looking to collect more submissions so that we can release LTBv2.
If you'd like to create new examples, you can take inspiration from the publicly available LTBv1 on HuggingFace and e.g. transplant those examples into different languages.
If you'd like to review other people's submissions, please reach out (requires having a few accepted submissions yourself).

{login_prompt}

{login_link}

Let us know if you have any questions.
Best, the LTB team
"""


async def has_sent_subject(email: str, subject: str) -> bool:
    async with _open_db() as db, db.execute(
        "SELECT 1 FROM sent_emails WHERE to_email = ? AND subject = ?",
        (email, subject),
    ) as cur:
        return await cur.fetchone() is not None


def format_submission_line(sub: dict) -> str:
    source_text = sub.get("source_text") or ""
    if not source_text:
        preview = "(media)"
    else:
        preview = source_text[:50].replace("\n", " ") + (
            "..." if len(source_text) > 50 else ""
        )
    return f"- #{sub['id']} {sub['source_lang']} -> {sub['target_lang']}: {preview}"


async def main():
    print("Fetching users and submissions...")
    users = await get_users()
    submissions = await get_submissions()

    # Group submissions by user_id
    user_submissions: dict[int, list[dict]] = {}
    for sub in submissions:
        uid = sub["user_id"]
        if uid not in user_submissions:
            user_submissions[uid] = []
        user_submissions[uid].append(sub)

    for user in users:
        uid = user["id"]
        email = user["email"]
        name = user["name"]
        username = user["username"]
        login_link = f"https://last-translation-benchmark.vilda.net/?user={urllib.parse.quote(str(username))}&token={user['magic_token']}"

        # User must have an email
        if not email:
            continue

        # Check notification consent
        # if not user["notification_consent"]:
        #     continue

        # Check if email already sent
        already_sent = await has_sent_subject(email, SUBJECT)
        if already_sent:
            continue

        all_subs = user_submissions.get(uid, [])
        returned_subs = [s for s in all_subs if s["status"] == "return"]

        if returned_subs:
            ex_lines = [format_submission_line(f) for f in returned_subs]
            ex_lines_i = random.sample(range(len(ex_lines)), min(len(ex_lines), 10))
            ex_lines_i.sort()
            ex_lines = [ex_lines[i] for i in ex_lines_i]
            ex_text = "\n".join(ex_lines)
            if len(returned_subs) > 10:
                ex_text += f"\n...and {len(returned_subs) - 10} more submissions."

            returned_section = RETURNED_SECTION_TEMPLATE.format(ex_text=ex_text)
            also = "also "
            login_prompt = "You can login and review your returned submissions using the following link:"
        else:
            returned_section = ""
            also = ""
            login_prompt = "You can login using the following link:"

        print(f"Sending to {name} <{email}> ({len(returned_subs)} returned submissions)...")
        body = BODY_TEMPLATE.format(
            name=name,
            returned_section=returned_section,
            also=also,
            login_prompt=login_prompt,
            login_link=login_link,
        )
        # send_email automatically adds to the sent_emails database
        success = await send_email(email, SUBJECT, body, user_obj=user, unsubscribe_footer=False)

        if success:
            print("Email sent successfully.")
        else:
            print("Failed to send email.")

        delay = random.uniform(5.0, 15.0)
        await asyncio.sleep(delay)


if __name__ == "__main__":
    asyncio.run(main())
