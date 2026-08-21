"""
Healthcare AI Agent — launcher

Run with:  python cli.py

Presents a menu and launches either the patient portal or the
operations console. You can also jump straight to either one:

    python patient_cli.py    # patient-facing shell
    python ops_cli.py        # staff / operations shell
"""
import sys
import asyncio


def _banner():
    print("""
============================================================
  Healthcare AI Operations Agent
============================================================
  [1]  Patient Portal     — book appointments, referrals,
                            check follow-ups (python patient_cli.py)

  [2]  Operations Console — referral queues, dashboards,
                            human-review tasks (python ops_cli.py)

  [q]  Quit
============================================================""")


def _pick() -> str:
    while True:
        try:
            choice = input("Select [1 / 2 / q]: ").strip().lower()
        except (EOFError, KeyboardInterrupt):
            return "q"
        if choice in ("1", "2", "q", "quit", "exit"):
            return choice
        print("  Please enter 1, 2, or q.")


async def _run_patient():
    # Import and run inline so startup (DB connect / seed) runs once.
    from patient_cli import main
    await main()


async def _run_ops():
    from ops_cli import main
    await main()


def main():
    _banner()
    choice = _pick()

    if choice == "1":
        asyncio.run(_run_patient())
    elif choice == "2":
        asyncio.run(_run_ops())
    else:
        print("Bye.")
        sys.exit(0)


if __name__ == "__main__":
    main()
