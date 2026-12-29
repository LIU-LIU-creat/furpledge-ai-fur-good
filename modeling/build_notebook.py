"""Convert furpledge_pipeline.py (# %% cells) into the Kaggle notebook."""
import re, sys
from pathlib import Path
import nbformat
here = Path(__file__).resolve().parent
src = (here / "furpledge_pipeline.py").read_text()
parts = re.split(r"^# %%(.*)$", src, flags=re.M)
nb = nbformat.v4.new_notebook()
for tag, body in zip(parts[1::2], parts[2::2]):
    body = body.strip("\n")
    if "markdown" in tag:
        nb.cells.append(nbformat.v4.new_markdown_cell("\n".join(l[2:] if l.startswith("# ") else l.lstrip("#") for l in body.splitlines())))
    else:
        nb.cells.append(nbformat.v4.new_code_cell(body))
nb.metadata["kernelspec"] = {"name": "python3", "display_name": "Python 3", "language": "python"}
out = here.parent / "notebooks" / "furpledge_modeling.ipynb"
nbformat.write(nb, out)
if "--run" in sys.argv:
    from nbclient import NotebookClient
    NotebookClient(nb, timeout=3600, kernel_name="furpledge", resources={"metadata": {"path": str(out.parent)}}).execute()
    nbformat.write(nb, out)
print(out, len(nb.cells))
