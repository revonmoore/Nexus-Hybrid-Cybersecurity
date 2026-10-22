"""
make_submission_zip.py - builds the Canvas submission ZIP for Assignment 6.

Run from the PROJECT ROOT (the folder that contains package.json):
    python make_submission_zip.py                      (any Python 3; no packages needed)
    python make_submission_zip.py --include-predictions   (also adds the 10 MB predictions_friday.csv)

What goes in (inside one folder, Assignment6_Revon_Moore/):
  README.md                      copy of botnet-research/README.md
  report/                        files from submission_docs/ (.pdf .docx .md), if that folder exists
  botnet-research/               code, requirements, saved models, measured results and figures
  kaggle-analysis/data/          a note saying where the Kaggle Parquet files go (the data itself is NOT included)
  website/                       public/kaggle-analysis.html and public/xss-lab.html

What never goes in: .env or any credentials, .venv, node_modules, .git, __pycache__, backups, *.parquet,
and the website's React source. The script refuses to finish if a forbidden file slips in.
"""
import sys
import zipfile
from pathlib import Path

ROOT = Path.cwd()
TOP = "Assignment6_Revon_Moore"
OUT = ROOT / "Revon_Moore_Assignment6_Submission.zip"
INCLUDE_PREDICTIONS = "--include-predictions" in sys.argv

SKIP_DIRS = {".venv", "venv", "__pycache__", "node_modules", ".git", "data", "_archive", ".idea", ".vscode"}
SKIP_SUFFIXES = (".pyc", ".backup", ".parquet", ".log.tmp")
SKIP_NAMES = {"apply_improvement_ui.py", "check_dataset_files.py"}     # site-patching and unused scripts
FORBIDDEN_NAMES = (".env",)                                              # never allowed in the ZIP
MAX_MB = 25

NOTE = """Place the Kaggle dataset files here.

Dataset: CIC-IDS2017, cleaned Parquet version
https://www.kaggle.com/datasets/dhoogla/cicids2017

Put the eight *-no-metadata.parquet files in this folder. The scripts use
Benign-Monday-no-metadata.parquet and Botnet-Friday-no-metadata.parquet.
The data is not included in this ZIP because of its size.
"""


def fail(msg):
    print("\nSTOPPED: " + msg)
    sys.exit(1)


def allowed(path: Path, base: Path) -> bool:
    rel = path.relative_to(base)
    if any(part in SKIP_DIRS for part in rel.parts[:-1]):
        return False
    name = path.name
    if name in SKIP_NAMES or name.endswith(SKIP_SUFFIXES) or name.startswith(".env"):
        return False
    if name == "predictions_friday.csv" and not INCLUDE_PREDICTIONS:
        return False
    return True


def main():
    bot = ROOT / "botnet-research"
    pub = ROOT / "public"
    if not bot.is_dir() or not pub.is_dir():
        fail("run this from the project root (the folder that contains botnet-research and public).")

    entries = []          # (source Path or None, archive name, text or None)

    readme = bot / "README.md"
    if not readme.exists():
        fail("botnet-research/README.md is missing.")
    entries.append((readme, f"{TOP}/README.md", None))

    for p in sorted(bot.rglob("*")):
        if p.is_file() and allowed(p, bot):
            entries.append((p, f"{TOP}/botnet-research/{p.relative_to(bot).as_posix()}", None))

    for name in ("kaggle-analysis.html", "xss-lab.html"):
        src = pub / name
        if not src.exists():
            fail(f"public/{name} is missing.")
        entries.append((src, f"{TOP}/website/{name}", None))

    entries.append((None, f"{TOP}/kaggle-analysis/data/PLACE_PARQUET_FILES_HERE.txt", NOTE))

    docs = ROOT / "submission_docs"
    report_files = []
    if docs.is_dir():
        for p in sorted(docs.iterdir()):
            if p.is_file() and p.suffix.lower() in (".pdf", ".docx", ".md"):
                entries.append((p, f"{TOP}/report/{p.name}", None))
                report_files.append(p.name)

    # safety checks before writing anything
    for src, arc, text in entries:
        low = arc.lower()
        if any(part in low.split("/") for part in (".venv", "node_modules", ".git")) or low.endswith(".parquet"):
            fail(f"forbidden item in the list: {arc}")
        if any(arc.split("/")[-1].lower().startswith(n) for n in FORBIDDEN_NAMES):
            fail(f"credential file in the list: {arc}")
        if src is not None and src.stat().st_size > MAX_MB * 1024 * 1024:
            fail(f"{arc} is larger than {MAX_MB} MB.")

    if OUT.exists():
        OUT.unlink()
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        for src, arc, text in entries:
            if src is None:
                z.writestr(arc, text)
            else:
                z.write(src, arc)

    # read it back and list it
    total = 0
    with zipfile.ZipFile(OUT) as z:
        bad = z.testzip()
        if bad:
            fail(f"the ZIP failed its integrity check at {bad}.")
        names = z.namelist()
        print(f"\nContents of {OUT.name}:")
        for info in z.infolist():
            total += info.file_size
            print(f"  {info.file_size / 1024:9.1f} KB  {info.filename}")
    print(f"\n{len(names)} files, {total / 1024 / 1024:.1f} MB uncompressed, {OUT.stat().st_size / 1024 / 1024:.1f} MB zipped")
    print(f"Saved: {OUT}")
    if not report_files:
        print("\nNOTE: no report was found. Export your report to PDF or Word, save it in the folder 'submission_docs',")
        print("      and run this script again to include it.")
    for needed in ("models/isolation_forest.joblib", "outputs/results.json", "outputs/improvement_results.json"):
        if f"{TOP}/botnet-research/{needed}" not in names:
            print(f"WARNING: {needed} is not in the ZIP. Run the experiment scripts first.")


if __name__ == "__main__":
    main()