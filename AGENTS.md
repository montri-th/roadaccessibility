# AGENTS.md

งานของ repo นี้ทำตามแผนใน `docs/access-plan/` (`plan.json` คือฉบับที่ใช้สั่งงาน) และกติกาข้อมูลของ CityMETER

## ก่อนเริ่มงาน

1. อ่าน object ของงานที่จะทำใน `docs/access-plan/plan.json` (`tasks[]` ตามรหัส `RA-xx`)
2. ทำเฉพาะงานนั้นเป็น pull request เดียว ตาม `steps` ตรวจตาม `acceptance` และรันคำสั่งใน `verify`
3. ถ้าต้องตัดสินเรื่องที่แผนไม่ได้ตอบ ให้หยุดแล้วถามเจ้าของ

## ต้องทำเสมอ

- เริ่มคำนวณจากเส้นถนน ไม่เริ่มจากพื้นที่ และเก็บเฉพาะเซลล์ที่มีถนนในแหล่งข้อมูล
- ให้สถานะแทนค่าที่ไม่มี (`no_road_in_source`, `not_yet` และสถานะอื่นในแผน)
- อ่านเกณฑ์และค่าตั้งจากไฟล์ใน `pipeline/` ที่ส่งออกจากชีตวิจัย ไม่เขียนเกณฑ์ซ้ำในโค้ด
- ผลต้องรันซ้ำได้ไบต์เดิมจากอินพุตเดิม และบันทึก SHA-256 ของอินพุตและผลใน `receipts/`
- ทุกตัวเลขที่แสดงบนหน้าจอมี dataset · source · date · boundary
- ติดป้ายประมาณการกับทุกค่าที่มาจากแบบจำลองโครงข่าย

## ห้าม

- ไม่ใส่ป้ายทำเลดีหรือไม่ดี
- ไม่เก็บหรือแสดงค่าที่ไม่มีข้อมูลเป็นศูนย์
- ไม่ประมาณจำนวนรถ จำนวนผู้มาเยือน จำนวนลูกค้า หรือรายได้จากรูปแบบถนน คนที่ขับมาถึงได้เรียกว่า “คน” ห้ามเรียกว่าลูกค้า
- ไม่บวกค่าของหน้าต่าง ค่าการไปถึง หรือจำนวนคนข้ามเซลล์
- ไม่แก้ไบต์ของข้อมูลรุ่น 0.1.0 ใน `data/` (นอก `data/access/`) ระบบอื่นปักรุ่นนั้นไว้ ค่าที่เพิ่มเข้าใหม่อยู่ใน `data/access/`
- ไม่ใช้เปอร์เซ็นไทล์ของรุ่นข้อมูลเป็นเกณฑ์
- ไม่ใช้ค่าที่แยกฝั่งถนนจัดอันดับย่านหรือศูนย์ และไม่อ้างยอดรถรายฝั่ง
- ไม่เก็บไฟล์ OpenStreetMap ดิบทั้งประเทศใน repo
- ไม่ใส่ลิงก์เอกสารภายใน รหัสไฟล์ หรือ path ในเครื่องในไฟล์ของ repo
- ไม่แก้ `docs/access-plan/plan.json` ด้วยมือ
- ไม่ merge เข้า `main` เมื่อ acceptance หรือ verify ยังไม่ผ่าน และไม่เปิด GitHub Pages ก่อนหน้าเดโมผ่านการตรวจครบ
- ไม่ใส่ลิงก์ GitHub บนหน้าเว็บหรือในเอกสารที่หน้าเว็บเปิด ตามที่เจ้าของขอเมื่อ 25 ธ.ค. 2569 (`tests/no-github-link.test.js`)

## คำสั่งตรวจ

```sh
python3 -I -m pytest pipeline/tests        # งานคำนวณ
bash pipeline/run_all.sh <ไฟล์ .osm.pbf> <ขอบตำบล> <data ของเดโม Road> <repo ของเดโมสาขา>   # คำนวณทั้งประเทศ (หน่วยความจำราว 11 GB)
```

## เดโมเว็บ

หน้าเว็บเป็นไฟล์นิ่ง ไม่มีขั้นตอน build ใช้ ES modules ใน `js/` กติกาข้างบนใช้กับหน้าเว็บทุกข้อ ส่วนนี้คือกติกาที่เพิ่มสำหรับหน้าเว็บ

ลำดับของสาระ

- หน้านำด้วยรูปแบบการเข้าถึงด้วยถนนของแต่ละเมือง จำนวนคนเป็นหลักฐานประกอบ ห้ามเป็นหัวข้อแรกของระดับไหน
- ชื่อรูปแบบถนนมาจากสามคำถาม: มีถนนพอไหม ส่วนใหญ่ทะลุหรือตัน และวนกลับได้ใกล้ไหม (`pipeline/streets.json`) ถนนใหญ่ที่ผ่านไม่เปลี่ยนชื่อ `tests/access-data.test.js` ตรวจว่าเมืองเก่าและย่านที่รู้จักขึ้นตามนั้น
- ประโยคที่บอกว่าโครงสร้างถนนทำให้เกิดอะไร ติดป้าย “ข้อสรุปจากโครงสร้างถนน” ทุกครั้ง หน้านี้ไม่ได้คาดการณ์จำนวนผู้มาเยือน และห้ามเขียนว่าการคาดการณ์แม่นเพราะข้อมูลชุดนี้
- ไม่เขียนว่าเมืองหรือรูปแบบไหนดีกว่า บอกว่าต่างกันอย่างไรและต้องดูอะไรต่อ

ความหมายของคำตอบ

- ช่องกว้างราว 143 ม. บอกว่ามีถนนอะไรผ่าน ห้ามเขียนว่าทำเลอยู่บนหรือติดถนนสายหลัก และต้องไล่ชื่อทุกแบบที่ผ่านช่อง
- ช่องที่ไม่มีถนนแบบ F2–F6 ตอบด้วยถนนที่ใกล้ที่สุด (`nearestRoad` ใน `js/place.js` ทำงานเหมือนตัวอ่านอ้างอิง `yolk/read.mjs`) และทุกข้อบอกว่าเป็นค่าของถนนนั้น
- วงรัศมีทุกวงเทียบกับ 64% ของถนนที่ตัดเป็นตารางสมบูรณ์ สถานะ “ไม่มีเส้นทางให้ขับมาถึง” เป็นข้อความ ห้ามเป็น 0%
- ส่วนของคนบอกเมื่อมีคนในวงตั้งแต่ 1,000 คน และส่วนของฝั่งบอกเมื่อฝั่งนั้นมีตั้งแต่ 300 คน ขีดแบ่งอื่นของโอกาสและอุปสรรคอยู่ใน `LIMITS` ของ `js/drive-in.js` ที่เดียว
- ลิงก์ไปเดโม Road เฉพาะช่วงถนนที่หน่วยงานนับรถ หน้านี้ไม่แสดงจำนวนรถ และห้ามเรียกค่าประมาณของเดโม Road ว่ายอดนับ
- ตัวเลขของรุ่นข้อมูลอ่านจาก `data/` ตอนเปิดหน้า ตัวเลขที่พิมพ์ในเอกสารหรือคำอธิบายต้องมีข้อตรวจใน `tests/data.test.js` หรือ `tests/access-data.test.js`

หน้าตาและภาษา

- ไฟล์ใน `js/shell/` และไฟล์กลางอื่นตาม `js/shell/manifest.json` เป็นชุดกลางของครอบครัวเดโม ไบต์เดียวกันทุก repo ห้ามแก้ที่นี่
- Since release 0.1.9 (2026-12-26): citymeter-shell 0.10.1: the dataset picker lists Non-bank, in Location. No data file changes.
- Since release 0.3.3 (2026-12-31): citymeter-shell 0.11.0. `js/find.js` is the register of names a reader may type; `js/shell/finder.js` lists them and opens what a name means, and it keeps the brand or the area that is on. Short links, sharing, places kept in the reader's browser and the next step are the shell's (`links.js`, `share.js`, `keep.js`); the market section says its findings as cards and reads about how many people live round a point (`brief.js`, `residents.js`). A picture never waits for CityMETER's building tiles: `inTime` (`building-units.js`) gives what has come in 2.5 seconds, OpenStreetMap stands in for the rest, and the pass runs once more when they are there. No data file of this page changes.
- Since release 0.3.4 (2026-12-31): citymeter-shell 0.12.0. When the page is left, one line of numbers goes to the site itself (`js/shell/count.js`); `js/shell/tally.js` holds its whole vocabulary, and the site reads nothing outside it. Something new worth counting is a word in `ACTIONS` and a `tally()` where it happens: never a name, a text, an address or a code for a reader. Public files say in short what was asked for and never quote the owner (`tests/shell.test.js` looks).
- Since release 0.3.5 (2026-12-31): citymeter-shell 0.13.0. `js/shell/zones.js` says of a kind of place where it gathers, what stands round it more than round other businesses of its districts (`why`) and what customers told those who asked (`asked`); `js/shell/clusters.js` does the same for factories and new companies over subdistricts that touch. Both read the packs of CityMETER · Administrative Area and do nothing on a page that has neither. Say what stands there, never that it is the reason; a name that is not of the registry says it is a draft. Files that do not come are asked for once, and again only when another address opens.
- Since release 0.3.6 (2027-01-01): citymeter-shell 0.14.0. `js/shell/parts.js` reads a register that arrives in parts: the site sends the whole country once, with points to two decimals (about 1 km), and the exact point, the address and the sources of a place in parts by province; the repository keeps the whole file, and a page opened from it asks for nothing. This page's own files arrive whole. `js/shell/count.js` names the page of terms of use beside the line that says use is counted.
- Since release 0.3.7 (2027-01-01): citymeter-shell 0.15.0. `mapTrouble` in `js/shell/maplibre-guard.js` turns the error of a map that cannot start into a sentence a reader understands (no WebGL, no memory, no file); `js/shell/market.js` takes its section and its strip away where the site holds no market files (a 404), instead of waiting for them, and says where the register of a kind does not reach (`beyond`), round a point as well: a few known places there are never read as few places; `js/shell/coming.js` is the new block “What opens, grows or closes”: it reads Administrative Area's `data/market/coming.json` (`citymeter-coming/1`) for the open area or within 5 km of the open point, keeps being built, announced, put off and past its date apart, and adds nothing up into a score or a forecast.
- Since release 0.3.8 (2027-01-01): citymeter-shell 0.16.0. `js/shell/datasets.js` lists Condo for Sale (`condosale`), Condo for Rent (`condorent`) and House for Sale (`housesale`), in Land; in `js/shell/links.js` the item of the first two is the condominium (`record`), of the third the estate (`estate`); `js/shell/coming.js` names the page's own place “here” instead of a distance to itself, and keeps a space between a name that ends in a bracket or a figure and the Thai word after it.
- สีตาม LDS 0.9.7: รูปแบบถนนและถนนที่ผ่านใช้สีและสัญลักษณ์ประจำแบบ ความยาวถนนต่อพื้นที่ใช้ `density.area` จำนวนคนใช้ `count` ส่วนของคนที่มาถึงได้ใช้ `li.accessibility` ครบ 41 สีทุกสเกล ระยะทางไม่ใช้สีข้อมูล ห้ามพิมพ์รหัสสีนอก `assets/theme.css` และ `js/scales.js`
- ทุกแถบ ทุกกลีบ และทุกแถวของตารางกดได้ และพาไปที่พื้นที่หรือทำเลที่อยู่เบื้องหลัง
- เครดิต ป้าย และปุ่มรองไม่บังหรือแข่งกับสาระ พื้นที่บอกเป็น ตร.กม. ไม่ใช้เฮกตาร์ ไม่ใช้กรอบวงเล็บหรือแถบสีข้างซ้ายเป็นของตกแต่ง
- ไทยต้องเป็นธรรมชาติและไม่มีศัพท์เทคนิคในหัวข้อ อังกฤษต้องครบ ข้อความที่สร้างจากข้อมูลเขียนสองภาษาตรงที่สร้างด้วย `L(ไทย, อังกฤษ)` ข้อความคงที่ของ `index.html` แปลใน `js/lang-en.js`
- หน้าเป็น `noindex, nofollow` และไม่ลิงก์ไปชุดนี้ใน production เพราะยังไม่มี
- ปุ่มสูงอย่างน้อย 44 px ตัวอักษรอย่างน้อย 12 px ไม่มีอะไรล้นกล่องหรือเลื่อนข้างที่ 320, 360, 393 px และเดสก์ท็อป

เมื่อเพิ่มโมดูลใน `js/` ให้รัน `node scripts/stamp-version.mjs` และเมื่อออกรุ่นใหม่ให้รัน `node scripts/stamp-version.mjs <YYYYMMDD-rN>` เพื่อให้ทุกไฟล์มี cache tag เดียวกัน

```sh
npm test                                                                                  # หน่วย ภาษา เอกสาร และข้อมูล (ข้อของข้อมูลข้ามเมื่อไม่มี data/)
node scripts/dev/serve.mjs --sibling administrativearea=<โฟลเดอร์> --sibling pharmacy=<โฟลเดอร์>   # เปิดหน้าพร้อมเดโมที่อ่านร่วมกัน
node scripts/audit-panel-overflow.mjs '{"width":393,"height":740,"lang":"th"}'             # วัดการล้นในเบราว์เซอร์จริง
node scripts/check-lds-parity.mjs --lds <ไฟล์ LDS 0.9.7>                                   # สีตรงกับ LDS
node <repo ของหน้ารวม>/scripts/check-new-demo.mjs . --family <repo ของเดโมในครอบครัว>          # ตัวตรวจเดโมใหม่และงบไฟล์
```
