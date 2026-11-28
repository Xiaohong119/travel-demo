# 种子POI库：真实知名地点，坐标为演示用近似值（生产环境替换为高德POI API实时数据）
# type: sight=景点 meal=餐饮 hotel=住宿
CITY_POIS: dict[str, list[dict]] = {
    "成都": [
        {"poi_id": "cd-001", "title": "成都大熊猫繁育研究基地", "type": "sight",
         "lng": 104.1443, "lat": 30.7327, "open": "07:30-18:00", "est_cost": 55,
         "tags": ["亲子", "必看", "适老"], "priority": 1},
        {"poi_id": "cd-002", "title": "宽窄巷子", "type": "sight",
         "lng": 104.0532, "lat": 30.6697, "open": "全天", "est_cost": 0,
         "tags": ["街区", "美食", "适老"], "priority": 2},
        {"poi_id": "cd-003", "title": "武侯祠", "type": "sight",
         "lng": 104.0473, "lat": 30.6449, "open": "09:00-18:00", "est_cost": 50,
         "tags": ["人文"], "priority": 3},
        {"poi_id": "cd-004", "title": "锦里", "type": "sight",
         "lng": 104.0464, "lat": 30.6459, "open": "全天", "est_cost": 0,
         "tags": ["美食", "夜景"], "priority": 4},
        {"poi_id": "cd-005", "title": "杜甫草堂", "type": "sight",
         "lng": 104.0275, "lat": 30.6601, "open": "09:00-18:00", "est_cost": 50,
         "tags": ["人文", "适老"], "priority": 5},
        {"poi_id": "cd-006", "title": "人民公园", "type": "sight",
         "lng": 104.0554, "lat": 30.6571, "open": "全天", "est_cost": 0,
         "tags": ["休闲", "适老"], "priority": 6},
        {"poi_id": "cd-007", "title": "成都博物馆", "type": "sight",
         "lng": 104.0619, "lat": 30.6570, "open": "09:00-20:00（周一闭馆）", "est_cost": 0,
         "tags": ["室内", "亲子"], "priority": 7},
        {"poi_id": "cd-101", "title": "成都特色火锅（春熙路）", "type": "meal",
         "lng": 104.0812, "lat": 30.6572, "open": "11:00-22:00", "est_cost": 100,
         "tags": ["餐饮"], "priority": 1},
        {"poi_id": "cd-102", "title": "锦里小吃街", "type": "meal",
         "lng": 104.0464, "lat": 30.6459, "open": "10:00-22:00", "est_cost": 60,
         "tags": ["餐饮"], "priority": 2},
        {"poi_id": "cd-103", "title": "清淡川菜馆（宽窄巷子店）", "type": "meal",
         "lng": 104.0532, "lat": 30.6697, "open": "10:00-21:00", "est_cost": 70,
         "tags": ["餐饮", "清淡"], "priority": 3},
    ],
    "北京": [
        {"poi_id": "bj-001", "title": "故宫博物院", "type": "sight",
         "lng": 116.3972, "lat": 39.9181, "open": "08:30-17:00（周一闭馆）", "est_cost": 60,
         "tags": ["必看", "人文"], "priority": 1},
        {"poi_id": "bj-002", "title": "天安门广场", "type": "sight",
         "lng": 116.3976, "lat": 39.9087, "open": "全天", "est_cost": 0,
         "tags": ["必看", "适老"], "priority": 2},
        {"poi_id": "bj-003", "title": "天坛公园", "type": "sight",
         "lng": 116.4107, "lat": 39.8822, "open": "06:30-22:00", "est_cost": 35,
         "tags": ["人文", "适老"], "priority": 3},
        {"poi_id": "bj-004", "title": "颐和园", "type": "sight",
         "lng": 116.2751, "lat": 39.9997, "open": "06:30-18:00", "est_cost": 30,
         "tags": ["休闲", "适老"], "priority": 4},
        {"poi_id": "bj-005", "title": "南锣鼓巷", "type": "sight",
         "lng": 116.4033, "lat": 39.9390, "open": "全天", "est_cost": 0,
         "tags": ["街区", "美食"], "priority": 5},
        {"poi_id": "bj-006", "title": "国家博物馆", "type": "sight",
         "lng": 116.4015, "lat": 39.9053, "open": "09:00-17:00（周一闭馆）", "est_cost": 0,
         "tags": ["室内", "亲子"], "priority": 6},
        {"poi_id": "bj-101", "title": "北京烤鸭店（前门店）", "type": "meal",
         "lng": 116.3988, "lat": 39.8994, "open": "10:00-21:00", "est_cost": 150,
         "tags": ["餐饮"], "priority": 1},
        {"poi_id": "bj-102", "title": "老北京炸酱面（南锣鼓巷店）", "type": "meal",
         "lng": 116.4033, "lat": 39.9390, "open": "10:00-20:00", "est_cost": 40,
         "tags": ["餐饮"], "priority": 2},
    ],
    "杭州": [
        {"poi_id": "hz-001", "title": "西湖风景名胜区", "type": "sight",
         "lng": 120.1491, "lat": 30.2460, "open": "全天", "est_cost": 0,
         "tags": ["必看", "休闲", "适老"], "priority": 1},
        {"poi_id": "hz-002", "title": "灵隐寺", "type": "sight",
         "lng": 120.0986, "lat": 30.2469, "open": "06:30-18:00", "est_cost": 75,
         "tags": ["人文"], "priority": 2},
        {"poi_id": "hz-003", "title": "清河坊街", "type": "sight",
         "lng": 120.1677, "lat": 30.2408, "open": "全天", "est_cost": 0,
         "tags": ["街区", "美食"], "priority": 3},
        {"poi_id": "hz-004", "title": "中国茶叶博物馆", "type": "sight",
         "lng": 120.1052, "lat": 30.2259, "open": "09:00-16:30（周一闭馆）", "est_cost": 0,
         "tags": ["室内", "亲子"], "priority": 4},
        {"poi_id": "hz-101", "title": "楼外楼（西湖醋鱼）", "type": "meal",
         "lng": 120.1482, "lat": 30.2559, "open": "10:30-20:00", "est_cost": 120,
         "tags": ["餐饮"], "priority": 1},
        {"poi_id": "hz-102", "title": "河坊街小吃", "type": "meal",
         "lng": 120.1677, "lat": 30.2408, "open": "09:00-21:00", "est_cost": 50,
         "tags": ["餐饮"], "priority": 2},
    ],
    "上海": [
        {"poi_id": "sh-001", "title": "外滩", "type": "sight",
         "lng": 121.4903, "lat": 31.2397, "open": "全天", "est_cost": 0,
         "tags": ["必看", "夜景"], "priority": 1},
        {"poi_id": "sh-002", "title": "豫园", "type": "sight",
         "lng": 121.4920, "lat": 31.2270, "open": "09:00-16:30", "est_cost": 40,
         "tags": ["人文", "适老"], "priority": 2},
        {"poi_id": "sh-003", "title": "南京路步行街", "type": "sight",
         "lng": 121.4795, "lat": 31.2360, "open": "全天", "est_cost": 0,
         "tags": ["购物"], "priority": 3},
        {"poi_id": "sh-004", "title": "田子坊", "type": "sight",
         "lng": 121.4669, "lat": 31.2101, "open": "全天", "est_cost": 0,
         "tags": ["街区"], "priority": 4},
        {"poi_id": "sh-005", "title": "上海博物馆", "type": "sight",
         "lng": 121.4750, "lat": 31.2286, "open": "09:00-17:00", "est_cost": 0,
         "tags": ["室内", "亲子"], "priority": 5},
        {"poi_id": "sh-101", "title": "南翔馒头店（豫园店）", "type": "meal",
         "lng": 121.4916, "lat": 31.2273, "open": "09:00-20:00", "est_cost": 80,
         "tags": ["餐饮"], "priority": 1},
        {"poi_id": "sh-102", "title": "城隍庙小吃", "type": "meal",
         "lng": 121.4908, "lat": 31.2260, "open": "08:00-21:00", "est_cost": 50,
         "tags": ["餐饮"], "priority": 2},
    ],
}

# 演示用固定汇率（生产环境接汇率API每日更新，PRD 5.2.3）
DEMO_RATES = {"CNY": 1.0, "USD": 7.1, "EUR": 7.8, "JPY": 0.048, "HKD": 0.91}

CITIES = list(CITY_POIS.keys())


def find_poi_by_title(city: str, title: str) -> dict | None:
    """POI白名单匹配：精确→包含匹配（去括号副标题后）"""
    pois = CITY_POIS.get(city, [])
    for p in pois:
        if title == p["title"]:
            return p
    for p in pois:
        core = p["title"].split("（")[0]
        if core and len(core) >= 2 and (core in title or title in core):
            return p
    return None
