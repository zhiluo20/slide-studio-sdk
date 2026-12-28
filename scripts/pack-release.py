import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile


ROOT = Path(__file__).resolve().parents[1]
ADAPTER = ROOT / "adapters" / "mcp"
SDK_NAME = "@slidestudio/sdk"
LOCAL_PATH = re.compile(rb"/(?:Users|home)/[^/ ]+/|[A-Za-z]:[\\/]+Users[\\/]+|/(?:private/)?(?:var/folders|tmp)/")
EXCLUDED = {"node_modules", "node-compile-cache", "__pycache__", "test", "tests", "__tests__", "spec", "examples"}
NPM = ["npm"]
if "npm_node_execpath" in os.environ and "npm_execpath" in os.environ:
    NPM = [os.environ["npm_node_execpath"], os.environ["npm_execpath"]]


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def pack_source(directory, temporary):
    manifest = read_json(directory / "package.json")
    if manifest.get("private") is not True or manifest["license"] != "Apache-2.0":
        raise ValueError(f"Check publication guard and license in {directory.name}")
    command = NPM + ["pack", "--offline", "--ignore-scripts", "--json", "--pack-destination", temporary]
    report, = json.loads(subprocess.check_output(command, cwd=directory))
    expected = {"package/" + path for path in [*manifest["files"], "package.json"]}
    with tarfile.open(temporary / report["filename"]) as archive:
        if set(archive.getnames()) != expected or any(not item.isfile() for item in archive):
            raise ValueError(f"Unexpected {manifest['name']} package inventory")
        files = {item.name.removeprefix("package/"): (archive.extractfile(item).read(), item.mode) for item in archive}
    manifest.pop("devDependencies", None)
    for command_name in ("test", "check:types", "check:package", "pack:release"):
        manifest["scripts"].pop(command_name, None)
    files["package.json"] = ((json.dumps(manifest, indent=2) + "\n").encode(), 0o644)
    return report["filename"], files


def runtime_files(directory):
    locked = read_json(directory / "package-lock.json")["packages"]
    installed = read_json(directory / "node_modules" / ".package-lock.json")["packages"]
    if set(installed) != set(locked) - {""}:
        raise ValueError("Use a clean checkout and npm ci --ignore-scripts for each package")
    for key, package in locked.items():
        if not key or package.get("dev"):
            continue
        base = directory / key
        if not key.startswith("node_modules/") or ".." in Path(key).parts or base.resolve() != base:
            raise ValueError(f"Not a local installation: {key}")
        if not package.get("integrity") or installed[key].get("integrity") != package["integrity"]:
            raise ValueError(f"Use a clean npm ci --ignore-scripts installation for {key}")
        metadata = read_json(base / "package.json")
        if metadata["version"] != package["version"] or metadata["license"] != package["license"]:
            raise ValueError(f"Dependency changed: {key}")
        binaries = set(package.get("bin", {}).values())
        has_license = False
        for path in sorted(base.rglob("*")):
            relative = path.relative_to(base)
            if any(part.startswith(".") or part in EXCLUDED for part in relative.parts):
                continue
            if path.is_symlink():
                raise ValueError(f"Unexpected link: {relative}")
            if not path.is_file():
                continue
            notice = path.name.lower().startswith(("license", "licence", "notice", "copying"))
            executable = relative.as_posix() in binaries
            if not (notice or executable or path.suffix in {".js", ".cjs", ".mjs", ".json", ".ts", ".mts", ".cts"}):
                continue
            has_license |= notice
            yield path.relative_to(directory).as_posix(), (path.read_bytes(), 0o755 if executable else 0o644)
        if key == "node_modules/saxes":
            license_path = ROOT / "docs" / "licenses" / f"saxes-{package['version']}-LICENSE.txt"
            yield key + "/LICENSE", (license_path.read_bytes(), 0o644)
        elif not has_license:
            raise ValueError(f"Missing upstream license: {key}")


def write_attachment(destination, files):
    manifest = json.loads(files["package.json"][0])
    manifest["dependencies"].update(manifest.pop("peerDependencies", {}))
    manifest["bundleDependencies"] = sorted(manifest["dependencies"])
    files["package.json"] = ((json.dumps(manifest, indent=2) + "\n").encode(), 0o644)
    with destination.open("xb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", compresslevel=6, mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w|") as archive:
            for name, (content, mode) in sorted(files.items()):
                if LOCAL_PATH.search(content) or b"node-compile-cache" in content:
                    raise ValueError(f"Local data in {name}")
                if manifest["name"] == SDK_NAME and (
                    name.startswith("adapters/") or b"@modelcontextprotocol" in content or b"anthropic" in content.lower()
                ):
                    raise ValueError(f"Adapter content in core: {name}")
                entry = tarfile.TarInfo("package/" + name)
                entry.size = len(content)
                entry.mode = mode
                archive.addfile(entry, io.BytesIO(content))
    print(f"{destination.name}: {len(files)} files, {destination.stat().st_size} bytes")


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: npm run pack:release -- <new-output-directory>")
    output = Path(sys.argv[1]).resolve()
    if output.exists():
        raise SystemExit("Use a new output directory; existing files are never replaced.")
    core = read_json(ROOT / "package.json")
    adapter = read_json(ADAPTER / "package.json")
    if core["version"] != adapter["version"] or adapter["peerDependencies"] != {SDK_NAME: core["version"]}:
        raise ValueError("Adapter and SDK versions must match")
    subprocess.run(NPM + ["run", "check:package"], cwd=ROOT, check=True)
    with tempfile.TemporaryDirectory() as temporary:
        core_name, core_source = pack_source(ROOT, Path(temporary))
        adapter_name, adapter_source = pack_source(ADAPTER, Path(temporary))
        dependencies = dict(runtime_files(ROOT))
        adapter_files = dict(adapter_source)
        for path, value in core_source.items():
            adapter_files[f"node_modules/{SDK_NAME}/{path}"] = value
        adapter_files.update(dependencies)
        for path, value in runtime_files(ADAPTER):
            if path in adapter_files and adapter_files[path] != value:
                raise ValueError(f"Conflicting bundled dependency: {path}")
            adapter_files[path] = value
        notices = adapter_source["THIRD_PARTY_NOTICES.md"][0]
        for package in ("@modelcontextprotocol/sdk", "zod"):
            if adapter_files[f"node_modules/{package}/LICENSE"][0] not in notices:
                raise ValueError(f"Refresh adapter notices for {package}")
        output.mkdir(parents=True)
        write_attachment(output / core_name, {**core_source, **dependencies})
        write_attachment(output / adapter_name, adapter_files)
        with (output / "SHA256SUMS").open("x", encoding="utf-8", newline="\n") as checksums:
            for name in (core_name, adapter_name):
                digest = hashlib.sha256((output / name).read_bytes()).hexdigest()
                checksums.write(f"{digest}  {name}\n")


if __name__ == "__main__":
    main()
