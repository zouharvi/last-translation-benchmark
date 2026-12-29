import asyncio
import json
from unittest.mock import AsyncMock

import pytest

from server import routers


@pytest.fixture
def leaderboard(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    server_dir = tmp_path / "server"
    server_dir.mkdir()
    monkeypatch.setattr(routers, "__file__", str(server_dir / "routers.py"))
    rows = [
        {"id": 1, "source_lang": "English (US)", "target_lang": "French", "tags": ["eval"]},
        {"id": 2, "source_lang": "German", "target_lang": "English", "tags": ["other"]},
    ]
    (data_dir / "v1.json").write_text(json.dumps(rows))
    participant = {
        "visibility": "visible",
        "info": {"mode": "text", "model_name": "Example"},
        "submissions": [
            {"id": 1, "verification": [False]},
            {"id": 2, "verification": [True]},
        ],
    }
    entries = AsyncMock(return_value=[participant])
    monkeypatch.setattr(routers, "get_leaderboard_entries", entries)
    return entries


def test_all_languages_match_the_scored_subset(leaderboard):
    result = asyncio.run(routers.get_leaderboard_results("text", "all"))
    assert result["lang1s"] == ["English", "German"]
    assert result["lang2s"] == ["English", "French"]
    assert result["models"][0]["score"] == 0.5


def test_empty_language_pair_is_not_a_zero_score(leaderboard):
    result = asyncio.run(routers.get_leaderboard_results("text", "eval", lang2="English"))
    assert result == {"lang1s": ["English"], "lang2s": ["French"], "models": []}
    leaderboard.assert_not_awaited()


def test_real_zero_score_is_preserved(leaderboard):
    result = asyncio.run(routers.get_leaderboard_results("text", "eval", lang1="English"))
    assert result["models"][0]["score"] == 0
