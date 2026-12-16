import asyncio
from unittest.mock import AsyncMock

import pytest
from last_translation_benchmark import routers, services
from last_translation_benchmark.models import VerifyReq
from last_translation_benchmark.utils import get_prompt_verify


@pytest.mark.parametrize("viewpoint", ["the audience", "the performers facing the audience"])
def test_verification_uses_the_requested_viewpoint(monkeypatch, viewpoint):
    # 上手 is the audience's right, but a performer's left when facing the audience.
    source = "カーテンコールでは、出演者は全員、上手から出てきてください。"
    translation = "谢幕时，请全体演员从右侧上场。"
    rule = "Is the entrance on the correct side from the requested viewpoint?"
    judge = AsyncMock(return_value="pass")
    monkeypatch.setattr(services, "call_llm_multimodal", judge)
    monkeypatch.setattr(routers, "save_user", AsyncMock())

    instructions = f"Give directions from the perspective of {viewpoint}."
    req = VerifyReq(
        source_text=source,
        source_instructions=instructions,
        translations=[translation],
        verification_rules=[rule],
    )
    asyncio.run(routers.verify_submission(req, {"quota": 1, "quota_used": 0}))

    prompt = judge.await_args.args[0]
    assert instructions in prompt
    assert source in prompt
    assert translation in prompt
    assert rule in prompt


def test_verification_without_instructions_keeps_media_prompt():
    args = ("", "A station", "Is a station mentioned?", "data:image/png;base64,")
    expected = (
        "Your goal is to verify whether a translation fulfills a criterion."
        "\n\nCriterion: Is a station mentioned?"
        "\n\nInput: (attached)"
        "\n\nTranslation to verify: A station"
        "\n\nOutput only pass or fail and nothing else."
        "\n\nUse the provided image as additional context."
    )
    assert get_prompt_verify(*args) == expected
    assert get_prompt_verify(*args, source_instructions="  ") == expected
