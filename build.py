# 把 listings.json 拼进模板，生成单文件 index.html。用法：py -3 -X utf8 build.py "2026-12-10 16:30"
import json, sys, pathlib

here = pathlib.Path(__file__).parent
db = json.loads((here / "listings.json").read_text(encoding="utf8"))
XQ = json.loads((here / "xq.json").read_text(encoding="utf8"))
stamp = sys.argv[1]

keep = ("id", "xq", "area", "orient", "hx", "floor", "tags", "brand", "price", "img", "first", "off", "prev", "pchg")
data = [{k: v[k] for k in keep if k in v and v[k] not in (None, "")} for v in db.values() if v.get("xq") in XQ]

html = (here / "template.html").read_text(encoding="utf8")
html = (html.replace("__DATA__", json.dumps(data, ensure_ascii=False, separators=(",", ":")))
            .replace("__XQ__", json.dumps(XQ, ensure_ascii=False, separators=(",", ":")))
            .replace("__DATE__", stamp))
for bad in ("东贤", "莉莉丝"):
    if bad in html:
        sys.exit("页面里出现了不该公开的词：" + bad)
(here / "index.html").write_text(html, encoding="utf8")
print("active", sum(1 for d in data if "off" not in d), "off", sum(1 for d in data if "off" in d), "bytes", len(html.encode("utf8")))
