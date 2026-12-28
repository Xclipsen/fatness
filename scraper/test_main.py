"""python -m unittest test_main  (needs requirements.txt; no browser, no network)"""

import asyncio
import signal
import unittest
from unittest import mock

from app import main

SETTINGS = main.Settings(
    mysports_url="https://www.mysports.com/studio", internal_token="x" * 16, gym_name="Gym", cache_seconds=60
)


class Page:
    """Shows `count`; with `broken` it crashed ("crash") or never answers ("hang")."""

    url = SETTINGS.mysports_url

    def __init__(self, count=0, broken=""):
        self.count, self.broken, self.closed = count, broken, False

    async def goto(self, *_args, **_kw):
        if self.broken == "crash":
            raise RuntimeError("Page crashed")

    async def wait_for_timeout(self, _ms): ...

    def locator(self, _selector):
        return self

    async def inner_text(self):
        return f"{self.count} Besucher"

    async def content(self):
        if self.broken == "hang":
            await asyncio.Event().wait()
        return ""

    async def close(self):
        self.closed = True


class Context:
    def __init__(self, *pages):
        self.pages = list(pages)

    async def new_page(self):
        if not self.pages:
            raise RuntimeError("Browser closed")
        return self.pages.pop(0)


class RenewedPage(unittest.IsolatedAsyncioTestCase):
    async def test_a_broken_page_is_replaced(self):
        for how in ("crash", "hang"):
            with self.subTest(how), mock.patch.object(main, "PAGE_TIMEOUT_SECONDS", 0.05):
                broken = Page(broken=how)
                scraper = main.Scraper(SETTINGS, None, Context(Page(count=25)), broken)
                with self.assertRaises((RuntimeError, TimeoutError)):
                    await scraper.get_occupancy()
                self.assertTrue(broken.closed)
                answer = await scraper.get_occupancy()
                self.assertEqual((answer.visitorCount, answer.stale), (25, False))

    async def test_an_old_count_is_marked_and_the_next_is_fresh(self):
        scraper = main.Scraper(SETTINGS, None, Context(Page(count=30)), first := Page(count=12))
        await scraper.get_occupancy()
        scraper.cache = main.CachedOccupancy(12, scraper.cache.observed_at, -1e9)
        first.broken = "crash"
        self.assertTrue((await scraper.get_occupancy()).stale)
        self.assertEqual((await scraper.get_occupancy()).visitorCount, 30)

    async def test_without_a_browser_the_process_ends(self):
        scraper = main.Scraper(SETTINGS, None, Context(), Page(broken="crash"))
        with mock.patch.object(main.os, "kill") as kill, self.assertRaises(RuntimeError):
            await scraper.get_occupancy()
        self.assertEqual(kill.call_args.args[1], signal.SIGTERM)


if __name__ == "__main__":
    unittest.main()
