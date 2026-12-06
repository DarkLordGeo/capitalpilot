import asyncio,sys,subprocess
from playwright.async_api import async_playwright
async def main(mode):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        pg=await b.new_page(viewport={"width":1920,"height":1080})
        await pg.goto("file:///home/claude/video/film.html"); await pg.wait_for_timeout(800)
        # preload images
        await pg.evaluate("Promise.all([...new Set(SH.map(s=>s[2]))].map(n=>new Promise(r=>{const i=new Image();i.onload=r;i.src='shots/'+n+'.jpg'})))")
        if mode=="test":
            for k,t in enumerate([52.5,56,61,65,70,74,78,84,90,94,98,102.5,107,115,119]):
                await pg.evaluate(f"render({t})"); await pg.wait_for_timeout(60)
                await pg.screenshot(path=f"/tmp/t{k:02d}.jpg",type="jpeg",quality=70)
        else:
            fps=30; T=120.0; n=int(T*fps)
            ff=subprocess.Popen(["ffmpeg","-loglevel","error","-y","-f","image2pipe","-framerate","30","-c:v","mjpeg","-i","-","-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart","/home/claude/video/tmp_silent.mp4"],stdin=subprocess.PIPE)
            for i in range(n):
                await pg.evaluate(f"render({i/fps})")
                ff.stdin.write(await pg.screenshot(type="jpeg",quality=92))
            ff.stdin.close(); ff.wait(); print("rc",ff.returncode)
        await b.close()
asyncio.run(main(sys.argv[1]))
