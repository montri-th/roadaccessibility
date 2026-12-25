# CityMETER: Road Accessibility

ชุดข้อมูลและเดโมเว็บที่ตอบว่า **“ทำเลนี้เข้าถึงทางถนนได้ง่ายแค่ไหน และเข้าทางไหน”** ของทุกจุดที่มีถนนในประเทศไทย เป็นส่วนหนึ่งของ CityMETER (Landometer)

*How reachable a location is by road, for every place in Thailand that has a road — part of CityMETER by Landometer.*

## สถานะ

**ข้อมูลรุ่น 0.1.0 คำนวณแล้วทั้งประเทศ และหน้าเดโมเปิดที่ <https://citymeter.pages.dev/roadaccessibility/>** (25 ธ.ค. 2569) คำนวณจากไฟล์ OpenStreetMap ที่มีข้อมูลถึง 25 ธ.ค. 2569 เวลาไทย สองรอบได้ไฟล์ไบต์เดียวกัน ไฟล์ข้อมูลสร้างใน branch `ra-data` แล้วเข้า `main` พร้อมหน้าเดโม สถานะของแต่ละงานดูได้จาก pull request และไฟล์ใน `receipts/`

## สิ่งที่อยู่ในชุดข้อมูล

- **หน้าถนน** (เซลล์ H3 ระดับ 10 กว้างราว 143 ม.): จุดนี้ติดถนนแบบไหน ลึกจากถนนสายหลักเท่าไร เข้าออกได้กี่ทาง
- **ย่านถนน** (ระดับ 9 กว้างราว 378 ม.): ถนนรอบทำเลทะลุถึงกันแค่ไหน และมีถนนสายหลักระดับใด จัดเป็น 8 ประเภทจากสองแกนที่วัดได้ ไม่มีป้ายทำเลดีหรือไม่ดี
- **การไปถึงตามถนน**: ในวงกลมรัศมี 1, 3, 5 กม. ไปถึงได้จริงตามถนนกี่ส่วน เป็นค่าจากแบบจำลองโครงข่าย ไม่ใช่เวลาเดินทาง
- **ดัชนีมีถนน**: ตรงไหนมีถนนในแหล่งข้อมูล ตรงไหนไม่มี และถนนที่ใกล้ที่สุดห่างราวเท่าไร

จุดที่ไม่มีถนนในแหล่งข้อมูลจะได้สถานะ “ไม่มีถนนในแหล่งข้อมูล ณ วันที่ของไฟล์” ไม่แสดงเป็นศูนย์ และไม่ยืนยันว่าไม่มีถนนจริง

## โครงของ repo

| โฟลเดอร์ | เนื้อหา |
|---|---|
| `docs/data-contract.md` | รูปแบบไฟล์ข้อมูลและความหมายของทุกช่อง |
| `docs/access-plan/` | แผนลงมือฉบับสาธารณะ (`README.md`, `plan.json`, `SOURCES.md`, `CHANGELOG.md`) |
| `pipeline/` | งานคำนวณจากไฟล์ OpenStreetMap ทั้งประเทศ รันทั้งหมดด้วย `pipeline/run_all.sh` |
| `yolk/` | ตัวอ่านและคู่มือของชุดนำเข้าสำหรับ Yolk (`yolk/README.md`) |
| `index.html` · `js/` · `assets/` · `vendor/` | หน้าเว็บของชุดข้อมูล (ดู “หน้าเดโม” ด้านล่าง) |
| `data/` | ไฟล์ของรุ่นข้อมูลที่หน้าเว็บอ่าน รายชื่อและ SHA-256 อยู่ใน `data/index.json` |
| `receipts/` | ใบรับของแต่ละรอบคำนวณ: อินพุต วันที่ของข้อมูล และ SHA-256 |
| `.github/workflows/` | งานที่รันบน GitHub Actions |

## หน้าเดโม

`index.html` คือหน้าเว็บของชุดข้อมูลนี้ อ่านไทยเป็นหลัก เติม `?lang=en` เพื่ออ่านอังกฤษ ที่อยู่คือ <https://citymeter.pages.dev/roadaccessibility/> และมีสำเนาบน GitHub Pages ที่ <https://montri-th.github.io/roadaccessibility/>

- [Product statement](PRODUCT_STATEMENT.md): คำถาม ผู้ใช้ และสิ่งที่หน้านี้ไม่อ้าง
- [วิธีจัดทำข้อมูล](DATA_METHOD.md): นิยาม ขีดแบ่ง ผลตรวจ และข้อจำกัด
- [ส่งต่องาน](handoff/README.md) และ [ผลตรวจของรุ่นนี้](handoff/VERIFICATION.md)

เปิดดูในเครื่องพร้อมเดโมที่หน้านี้อ่านร่วม (ขอบพื้นที่และกราฟบริบท) แล้วเข้า `http://127.0.0.1:4173/roadaccessibility/`

```sh
node scripts/dev/serve.mjs --sibling administrativearea=../administrativearea --sibling pharmacy=../pharmacy
npm test
```

| ไฟล์ | หน้าที่ |
|---|---|
| `js/app.js` | สถานะของหน้า การโหลด แผนที่ และปุ่ม |
| `js/data.js` · `js/cells.js` | โหลดไฟล์ของรุ่นข้อมูล ตรวจ SHA-256 และอ่านไฟล์ `.bin.gz` |
| `js/cell-tiles.js` · `js/map-layers.js` · `js/h3-loader.js` | สร้างช่องบนแผนที่ในเบราว์เซอร์ และวาดเป็นชั้นของแผนที่ |
| `js/place.js` · `js/site-card.js` | อ่านทำเลหนึ่งจุด และเขียนสามคำตอบ |
| `js/panel.js` · `js/tables.js` · `js/legend.js` · `js/trend-view.js` | แผงของพื้นที่ ตาราง คำอธิบายสี และบริบทของพื้นที่ |
| `js/kinds.js` · `js/scales.js` | แบบของถนน สี สัญลักษณ์ และสเกล |
| `js/areas.js` · `js/address.js` | ชื่อและรหัสพื้นที่ ที่อยู่ของหน้า และพิกัดที่วาง |
| `js/shell/` | ชุดกลางของครอบครัวเดโม ไม่แก้ที่นี่ |

## แหล่งข้อมูลและสัญญาอนุญาต

ข้อมูลถนนมาจาก OpenStreetMap © OpenStreetMap contributors ภายใต้ Open Database License (ODbL) 1.0 รายละเอียดอยู่ใน [`LICENSE-DATA.md`](LICENSE-DATA.md)

## สำหรับผู้ที่ทำงานต่อ

อ่าน [`AGENTS.md`](AGENTS.md) และ [`docs/access-plan/README.md`](docs/access-plan/README.md) ก่อน หนึ่งงานต่อหนึ่ง pull request
