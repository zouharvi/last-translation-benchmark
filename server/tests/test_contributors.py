import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

from server import routers


def test_contributor_cache_refreshes_counts_but_never_caches_consent(monkeypatch):
    monkeypatch.setattr(routers, "_contributor_summary", None)
    monkeypatch.setattr(routers, "_contributor_lock", asyncio.Lock())
    clock = [0.0]
    monkeypatch.setattr(routers, "time", SimpleNamespace(monotonic=lambda: clock[0]))
    user = {"id": 7, "name": "Example", "affiliation": "Lab", "credit_consent": True}
    monkeypatch.setattr(routers, "get_users", AsyncMock(return_value=[user]))
    submission = {"status": "accept", "user_id": 7, "source_lang": "English", "target_lang": "French"}
    rows = [submission] * 10 + [{**submission, "status": "reject"}]

    async def read_submissions():
        await asyncio.sleep(0)
        return rows

    fetch = AsyncMock(side_effect=read_submissions)
    monkeypatch.setattr(routers, "db_get_submissions", fetch)

    async def check():
        first, second = await asyncio.gather(routers.get_contributors(), routers.get_contributors())
        assert first == second
        assert first["total_submissions"] == 10
        assert first["rows"][0]["name"] == "Example"
        assert first["languages"] == [["English", 10], ["French", 10]]
        user["credit_consent"] = False
        anonymous = await routers.get_contributors()
        assert anonymous["rows"][0]["user_id"] == 0
        fetch.assert_awaited_once()

        clock[0] += 61
        rows[:] = [submission]
        fresh = await routers.get_contributors()
        assert fresh["total_submissions"] == 1
        assert fresh["rows"] == []
        assert fetch.await_count == 2

    asyncio.run(check())
