import asyncio
from playwright.async_api import async_playwright
OUT="/home/claude/video/shots/"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        pg=await b.new_page(viewport={"width":1920,"height":1080})
        await pg.goto("http://127.0.0.1:5173/"); await pg.wait_for_timeout(2000)
        async def shot(n): await pg.screenshot(path=OUT+n+".jpg",type="jpeg",quality=92)
        await pg.click("nav >> text=Operations"); await pg.wait_for_timeout(900)
        await pg.click("text=Pay €4.2M to Rheinwerk"); await pg.wait_for_timeout(600)
        await pg.click("text=Files (2)"); await pg.wait_for_timeout(300)
        await pg.click("text=Preview >> nth=0"); await pg.wait_for_timeout(700); await shot("18_xml")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        await pg.click("nav >> text=Skills"); await pg.wait_for_timeout(1000); await shot("19_skills")
        await pg.click("nav >> text=Settings & audit"); await pg.wait_for_timeout(1000); await shot("20_audit")
        await pg.click("nav >> text=Operations"); await pg.wait_for_timeout(900); await pg.click("text=Compare 3 loan offers"); await pg.wait_for_timeout(800)
        panel=pg.locator("[role=tabpanel]").first
        for i,y in enumerate([380,820]):
            await panel.evaluate(f"e=>e.scrollTo(0,{y})"); await pg.wait_for_timeout(400); await shot(f"21_loans_{i}")
        await pg.click("nav >> text=Overview"); await pg.wait_for_timeout(1500)
        await pg.mouse.wheel(0,600); await pg.wait_for_timeout(600); await shot("22_dashboard_b")
        await b.close()
asyncio.run(main())
