"""Tests of the room probe's assertions. Run with python -B tools/test_jam_probe.py."""

import json
import unittest
from unittest.mock import AsyncMock, patch

from jam_probe import Member, matches_queue, track


class ProbeTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.member = Member("ROOM", "test", {}, "http://127.0.0.1")
        self.member.ws = AsyncMock()

    async def test_sync_discards_previous_broadcast_and_unrelated_pong(self):
        self.member.ws.recv.side_effect = [
            json.dumps({"type": "queue", "queue": {"seq": 1}}),
            json.dumps({"type": "pong", "clientMs": 41}),
            json.dumps({"type": "queue", "queue": {"seq": 2}}),
            json.dumps({"type": "pong", "clientMs": 42}),
            json.dumps({"type": "queue", "queue": {"seq": 3}}),
        ]
        with patch("jam_probe.time.time_ns", return_value=42_000_000):
            self.assertEqual(await self.member.sync_queue(), {"seq": 3})
        sent = [json.loads(call.args[0]) for call in self.member.ws.send.await_args_list]
        self.assertEqual(sent, [{"type": "ping", "clientMs": 42}, {"type": "syncQueue"}])

    async def test_connection_loss_fails_even_after_receiving_an_old_queue(self):
        self.member.ws.recv.side_effect = [
            json.dumps({"type": "queue", "queue": {"seq": 1}}),
            ConnectionError("disconnected"),
        ]
        with self.assertRaises(ConnectionError):
            await self.member.sync_queue()

    async def test_setup_denial_fails_the_probe(self):
        self.member.ws.recv.return_value = json.dumps({"type": "error", "error": "rate_limited"})
        with self.assertRaisesRegex(RuntimeError, "rate_limited"):
            await self.member.control("setQueue", queue=[])

    async def test_expected_denial_is_returned_for_verification(self):
        self.member.ws.recv.return_value = json.dumps(
            {"type": "error", "error": "host_only", "message": "Host controls only"}
        )
        errors = await self.member.control("queueAdd", allow_error=True, tracks=[track(1)])
        self.assertEqual(errors, [("host_only", "Host controls only")])

    def test_queue_length_alone_cannot_pass(self):
        queue = {"index": -1, "items": [track(1), track(2)]}
        self.assertTrue(matches_queue(queue, -1, [1, 2]))
        self.assertFalse(matches_queue(queue, 0, [1, 2]))
        self.assertFalse(matches_queue(queue, -1, [2, 1]))


if __name__ == "__main__":
    unittest.main()
