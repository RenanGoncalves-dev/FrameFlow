import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PKG_FILE = ROOT / "package.json"
TAURI_CONF = ROOT / "src-tauri" / "tauri.conf.json"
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


def sync_tauri_version(version: str) -> None:
    if not TAURI_CONF.exists():
        return
    conf = json.loads(TAURI_CONF.read_text(encoding="utf-8"))
    conf["version"] = version
    TAURI_CONF.write_text(json.dumps(conf, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    if not PKG_FILE.exists():
        sys.exit("Erro: package.json não encontrado.")

    pkg = json.loads(PKG_FILE.read_text(encoding="utf-8"))
    current = pkg.get("version", "1.0.0")

    print(f"Versão atual do FrameFlow: v{current}")
    choice = input("Atualizar versão? [p]atch / [m]inor / [M]ajor / [Enter] manter: ").strip()
    new_version = bump_version(current, {"p": "patch", "m": "minor", "M": "major"}.get(choice, "none"))
    build_num = get_commit_count() + 1

    pkg["version"] = new_version
    PKG_FILE.write_text(json.dumps(pkg, indent=2) + "\n", encoding="utf-8")
    sync_tauri_version(new_version)
    print(f"Nova versão: v{new_version}-b{build_num}")

    run("npx tsc --noEmit")
    run("npm run build")

    build_local = input("\nCompilar localmente antes de enviar? [1] Apenas AppImage (Linux) | [2] Apenas APK (Android) | [3] Ambos | [Enter] Pular (só nuvem): ").strip()
    RELEASES_DIR.mkdir(exist_ok=True)

    if build_local in ("1", "3"):
        if not TAURI_CONF.exists():
            sys.exit("Erro: src-tauri/tauri.conf.json não encontrado.")
        run("npm run desktop:build -- --bundles appimage")
        bundle_dir = ROOT / "src-tauri" / "target" / "release" / "bundle" / "appimage"
        appimages = sorted(bundle_dir.glob("*.AppImage"), key=os.path.getmtime, reverse=True)
        if not appimages:
            sys.exit("Erro: Nenhum .AppImage encontrado.")
        dest_linux = RELEASES_DIR / f"FrameFlow-v{new_version}-b{build_num}-linux-x86_64.AppImage"
        shutil.copy2(appimages[0], dest_linux)
        dest_linux.chmod(0o755)
        print(f"AppImage salvo em: {dest_linux}")

    if build_local in ("2", "3"):
        run("npx cap sync android")
        run("./gradlew assembleDebug", cwd=ROOT / "android")
        apk_src = ROOT / "android" / "app" / "build" / "outputs" / "apk" / "debug" / "app-debug.apk"
        dest_apk = RELEASES_DIR / f"FrameFlow-v{new_version}-b{build_num}.apk"
        shutil.copy2(apk_src, dest_apk)
        print(f"APK salvo em: {dest_apk}")

    tag = f"v{new_version}-b{build_num}"
    run("git add -A")
    run(f'git diff --cached --quiet || git commit -m "chore(release): FrameFlow {tag}"')
    run(f'git tag -fa "{tag}" -m "FrameFlow Release {tag}"')

    push_ans = input(f"\nEnviar commit e tag {tag} para o GitHub (dispara Windows .exe, Linux .AppImage e Android .apk)? [S/n]: ").strip().lower()
    if push_ans in ("", "s", "y"):
        run("git push --follow-tags")
        print("\nEnviado! Acompanhe os builds em Actions/Releases no GitHub.")


if __name__ == "__main__":
    main()
