import asyncio
from playwright.async_api import async_playwright
OUT="/home/claude/video/shots/"
A="Pay €4.2 million to our supplier in Germany next week. Our bank has a €1 million transfer limit."
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        pg=await b.new_page(viewport={"width":1920,"height":1080},device_scale_factor=1)
        await pg.request.post("http://127.0.0.1:8000/api/demo/reset")
        await pg.goto("http://127.0.0.1:5173/"); await pg.wait_for_timeout(2500)
        async def shot(n): await pg.screenshot(path=OUT+n+".jpg",type="jpeg",quality=92)
        await shot("01_home")
        ta=pg.locator("textarea")
        await ta.click(); await ta.type(A[:48],delay=5); await shot("02_typing_a")
        await ta.type(A[48:],delay=5); await shot("03_typed")
        await pg.keyboard.press("Enter"); await pg.wait_for_timeout(250); await shot("04_pending")
        await pg.wait_for_selector("[data-action=answer]"); await pg.wait_for_timeout(2500); await shot("05_questions")
        await pg.click("[data-answer='beneficiary_id:ben-rheinwerk']")
        await pg.click("[data-answer='limit_basis:per_transaction']")
        await pg.click("[data-answer='date:2026-12-14']"); await pg.wait_for_timeout(200); await shot("06_answered")
        await pg.click("[data-action=answer]"); await pg.wait_for_selector("[data-action=submit]"); await pg.wait_for_timeout(2800); await shot("07_ready")
        panel=pg.locator("aside [role=tabpanel]").first
        for i,y in enumerate([700,1400,2100,2800,3500]):
            await panel.evaluate(f"e=>e.scrollTo(0,{y})"); await pg.wait_for_timeout(350); await shot(f"08_panel_{i}")
        await pg.click("text=Files"); await pg.wait_for_timeout(300); await shot("09_files")
        await pg.click("text=Skills (7)"); await pg.wait_for_timeout(300); await shot("09b_skills")
        await pg.click("[data-action=submit]"); await pg.wait_for_timeout(900); await shot("10_submitted")
        await pg.select_option("header select","u-priya"); await pg.click("nav >> text=Approvals"); await pg.wait_for_timeout(900); await shot("11_approvals")
        await pg.click("[data-action=approve]"); await pg.wait_for_timeout(1000)
        await pg.select_option("header select","u-daniel"); await pg.wait_for_timeout(600); await shot("12_cfo")
        await pg.click("[data-action=approve]"); await pg.wait_for_timeout(1200); await shot("13_approved")
        for key,name in [("B","14_loans"),("C","15_treasury"),("D","16_fx")]:
            await pg.click("aside >> text=New conversation"); await pg.wait_for_timeout(800)
            await pg.click(f"[data-scenario={key}]"); await pg.wait_for_selector("aside [role=tabpanel] .rounded-lg",timeout=15000); await pg.wait_for_timeout(2800); await shot(name)
            panel=pg.locator("aside [role=tabpanel]").first
            await panel.evaluate("e=>e.scrollTo(0,520)"); await pg.wait_for_timeout(400); await shot(name+"_b")
        await pg.click("nav >> text=Overview"); await pg.wait_for_timeout(1800); await shot("17_dashboard")
        await b.close()
asyncio.run(main())
