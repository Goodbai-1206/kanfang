# 把贝壳抓到的房源清单拼进模板，生成单文件 index.html
import json, sys, pathlib

here = pathlib.Path(__file__).parent
rows = [x.split("|") for x in json.loads((here / "rent_rows.json").read_text(encoding="utf8"))]

XQ = {
    "乐山四五村": {"zone": "徐家汇", "year": "1989-1990", "st": "距 1 号线徐家汇站约 459 米", "dx": [74, 53], "ll": [45, 25]},
    "乐山六七村": {"zone": "徐家汇", "year": "1988-1989", "st": "距 1 号线徐家汇站约 661 米", "dx": [76, 53], "ll": [47, 25]},
    "乐山二村": {"zone": "徐家汇", "year": "1980-1989", "st": "距 1 号线徐家汇站约 624 米", "dx": [77, 53], "ll": [48, 25]},
    "天平小区": {"zone": "徐家汇", "year": "1982-1996", "st": "距 1 号线徐家汇站约 526 米", "dx": [71, 52], "ll": [41, 25]},
    "凯歌公寓": {"zone": "徐家汇", "year": "1992", "st": "距 1 号线徐家汇站约 713 米", "note": "通勤没单独测，可参考乐山二村"},
    "田林十二村": {"zone": "漕宝路", "year": "1980-1996", "st": "距漕宝路站约 827 米，离 12 号线桂林公园站更近", "dx": [80, 58], "ll": [50, 20]},
    "漕泾一村": {"zone": "漕宝路", "year": "1980-1988", "st": "距 1 号线漕宝路站约 950 米", "dx": [78, 57], "ll": [49, 20]},
    "康健路77弄": {"zone": "漕宝路", "year": "1957-1984", "st": "距 1 号线漕宝路站约 758 米", "dx": [75, 56], "ll": [46, 20]},
}

imgs = json.loads((here / "img_map.json").read_text(encoding="utf8")) if (here / "img_map.json").exists() else {}
def img_of(code):
    u = imgs.get(code, "")
    if not u or "/default/" in u:
        return ""
    return u.replace(".250x182.jpg", ".500x364.jpg")

seen, data = set(), []
for code, xq, area, orient, hx, floor, tags, brand, price in rows:
    if xq not in XQ or code in seen:
        continue
    seen.add(code)
    data.append({"id": code, "xq": xq, "area": int(area), "orient": orient, "hx": hx,
                 "floor": floor.replace("（", " ").replace("）", ""), "tags": tags, "brand": brand, "price": int(price), "img": img_of(code)})

html = (here / "template.html").read_text(encoding="utf8")
html = html.replace("__DATA__", json.dumps(data, ensure_ascii=False)).replace("__XQ__", json.dumps(XQ, ensure_ascii=False)).replace("__DATE__", sys.argv[1])
(here / "index.html").write_text(html, encoding="utf8")
print("with img", sum(1 for d in data if d["img"]), "listings", len(data), "bytes", len(html.encode("utf8")))
