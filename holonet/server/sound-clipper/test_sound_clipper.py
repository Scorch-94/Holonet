# Copyright 2026 Holonet contributors
#
# SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
# Please see LICENSE files in the repository root for full details.

"""Tests for the sound clipper's checks. Run with: python3 -m unittest test_sound_clipper.py"""

import unittest

from sound_clipper import RateLimiter, check_clip, youtube_video_id


class YouTubeLinkTests(unittest.TestCase):
    def test_accepts_youtube_video_links(self):
        for link in [
            "https://www.youtube.com/watch?v=9FLRHejWAo8",
            "https://www.youtube.com/watch?v=9FLRHejWAo8&t=65s",
            "https://youtu.be/9FLRHejWAo8?si=abc",
            "https://m.youtube.com/watch?v=9FLRHejWAo8",
            "https://www.youtube.com/shorts/9FLRHejWAo8",
        ]:
            self.assertEqual(youtube_video_id(link), "9FLRHejWAo8", link)

    def test_refuses_everything_else(self):
        for link in [
            "http://www.youtube.com/watch?v=9FLRHejWAo8",
            "https://evil.example/watch?v=9FLRHejWAo8",
            "https://www.youtube.com.evil.example/watch?v=9FLRHejWAo8",
            "https://www.youtube.com/watch?v=--exec=rm",
            "https://www.youtube.com/playlist?list=PL123",
            "file:///etc/passwd",
            "not a link",
        ]:
            self.assertIsNone(youtube_video_id(link), link)


class ClipTests(unittest.TestCase):
    def test_clip_limits(self):
        self.assertEqual(check_clip(12, 5), (12.0, 5.0))
        for start, seconds in [(-1, 5), (0, 0), (0, 16), ("x", 5)]:
            with self.assertRaises(ValueError):
                check_clip(start, seconds)

    def test_rate_limit(self):
        limiter = RateLimiter(2)
        self.assertTrue(limiter.allow("@a:trevors.cloud"))
        self.assertTrue(limiter.allow("@a:trevors.cloud"))
        self.assertFalse(limiter.allow("@a:trevors.cloud"))
        self.assertTrue(limiter.allow("@b:trevors.cloud"))


if __name__ == "__main__":
    unittest.main()
