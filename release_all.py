import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def run_step(script_name: str) -> None:
    script = ROOT / script_name
    if not script.exists():
        print(f"Aviso: {script_name} não encontrado, pulando.")
        return
    print(f"\n{'=' * 50}\nExecutando {script_name}...\n{'=' * 50}")
    subprocess.run([sys.executable, str(script)], check=True, cwd=ROOT)


def main() -> None:
    print("Pipeline de Release Completo - FrameFlow (Android + Linux + Windows)")
    target = input("O que deseja compilar? [1] Apenas Desktop (Win/Linux) | [2] Apenas Android (APK) | [3] Todos: ").strip()

    if target == "1":
        run_step("build_desktop.py")
    elif target == "2":
        run_step("build_apk.py")
    elif target == "3":
        run_step("build_desktop.py")
        run_step("build_apk.py")
    else:
        print("Opção inválida.")


if __name__ == "__main__":
    main()
