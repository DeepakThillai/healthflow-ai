import asyncio, httpx

async def main():
    async with httpx.AsyncClient(base_url="http://localhost:8000", timeout=15) as c:
        r = await c.post("/auth/staff/signin",
                         json={"email": "ops@demo.healthcare", "password": "demo1234"})
        token = r.json()["token"]
        h = {"Authorization": f"Bearer {token}"}

        r = await c.get("/ops/dashboard", headers=h)
        print("Status:", r.status_code)
        print("Body:", r.json())

asyncio.run(main())
