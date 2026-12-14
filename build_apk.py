import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PKG_FILE = ROOT / "package.json"
ANDROID_DIR = ROOT / "android"
RELEASES_DIR = ROOT / "releases"


def run(cmd: str, cwd: Path = ROOT) -> None:
    print(f"\n> {cmd}")
    subprocess.run(cmd, shell=True, check=True, cwd=cwd)


def get_commit_count() -> int:
    try:
        out = subprocess.check_output(["git", "rev-list", "--count", "HEAD"], cwd=ROOT, text=True)
        return max(int(out.strip()), 1)
    except Exception:
        return 1


def bump_version(current: str, bump_type: str) -> str:
    clean = current.lstrip("v")
    parts = clean.split(".")
    major, minor, patch = (int(parts[0]), int(parts[1]), int(parts[2])) if len(parts) == 3 else (1, 0, 0)
    if bump_type == "major":
        return f"{major + 1}.0.0"
    if bump_type == "minor":
        return f"{major}.{minor + 1}.0"
    if bump_type == "patch":
        return f"{major}.{minor}.{patch + 1}"
    return clean


def main() -> None:
    pkg = json.loads(PKG_FILE.read_text(encoding="utf-8"))
    current_version = pkg.get("version", "1.0.0")

    print(f"Versão atual do FrameFlow: v{current_version}")
    choice = input("Tipo de atualização [p]atch / [m]inor / [M]ajor / [Enter] manter: ").strip()

    bump_map = {"p": "patch", "m": "minor", "M": "major"}
    bump_type = bump_map.get(choice, "none")
    new_version = bump_version(current_version, bump_type)

    if new_version != current_version:
        pkg["version"] = new_version
        PKG_FILE.write_text(json.dumps(pkg, indent=2) + "\n", encoding="utf-8")
        print(f"Versão atualizada para: v{new_version}")
        run(f'git add package.json && git commit -m "chore(release): bump version to v{new_version}"')

    run("npx tsc --noEmit")
    run("npm run build")
    run("npx cap sync android")
    run("./gradlew assembleDebug", cwd=ANDROID_DIR)

    apk_dir = ANDROID_DIR / "app" / "build" / "outputs" / "apk" / "debug"
    apks = sorted(apk_dir.glob("*.apk"), key=os.path.getmtime, reverse=True)
    if not apks:
        sys.exit("Erro: Nenhum APK gerado encontrado.")

    build_num = get_commit_count()
    versioned_name = f"FrameFlow-v{new_version}-b{build_num}-debug.apk"

    RELEASES_DIR.mkdir(exist_ok=True)
    dest = RELEASES_DIR / versioned_name
    shutil.copy2(apks[0], dest)
    print(f"\nAPK gerado em: {dest}")

    run(f'git add -f "{dest}" android/app/build.gradle build_apk.py .gitignore')
    run(f'git commit -m "build(android): release {versioned_name}"')

    if new_version != current_version:
        run(f'git tag -fa "v{new_version}" -m "Release v{new_version}"')

    push_ans = input("\nEnviar commit, APK e tags para o Git remoto agora? [S/n]: ").strip().lower()
    if push_ans in ("", "s", "y"):
        run("git push --follow-tags")
        print("APK e tags enviados com sucesso para o Git!")


if __name__ == "__main__":
    main()
