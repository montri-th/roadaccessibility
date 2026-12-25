# แหล่งที่ใช้

ตรวจเมื่อ 2026-12-25

## repo ที่อ่าน

| repo | commit | ใช้ทำอะไร |
|---|---|---|
| `montri-th/road` | `9b9f60ac12a5c62a7d9508338b491c3015208e8b` | แนวเส้นของหน่วยงาน ค่านับรถ และวิธีอ่าน OSM ที่ใช้อยู่ |
| `montri-th/citymeter` | `be3026574e5bc1eb85f75af41c11f55e40dc95a5` | คู่มือเดโมใหม่ 1.2.0 ตัวตรวจ และรายชื่อเดโมของครอบครัว |
| `montri-th/administrativearea` | `35344d8a54aa5ba05f5b21c891f5fe3312a0fbd9` | ต้นแบบ “เขตปกครอง” ที่คู่มือเดโมใหม่ปักไว้ (รุ่น 0.7.0) |

## แหล่งภายนอก

| รหัส | แหล่ง | ที่อยู่ | ใช้ยืนยันเรื่อง | ตรวจเมื่อ |
|---|---|---|---|---|
| X-01 | OpenStreetMap — Copyright and License | https://www.openstreetmap.org/copyright | ข้อมูล OSM ใช้สัญญา ODbL ต้องแสดงที่มา และถ้าดัดแปลงหรือต่อยอดข้อมูล เผยแพร่ผลได้ภายใต้สัญญาเดียวกันเท่านั้น | 2026-12-25 |
| X-02 | Geofabrik — Our Download Server | https://www.geofabrik.de/data/download.html | มีไฟล์รายประเทศและไฟล์ส่วนต่างรายวัน · ข้อมูลที่มาจาก OSM บนเซิร์ฟเวอร์ใช้สัญญา ODbL 1.0 | 2026-12-25 |
| X-03 | Cloudflare Pages — Limits | https://developers.cloudflare.com/pages/platform/limits/ | แผนไม่เสียเงินรับได้ 20,000 ไฟล์ต่อไซต์ และไฟล์เดียวไม่เกิน 25 MiB | 2026-12-25 |
| X-04 | H3 — Hierarchical grid functions | https://h3geo.org/docs/api/hierarchy | มีฟังก์ชัน cellToChildPos และ childPosToCell สำหรับอ้างเซลล์ลูกด้วยลำดับภายในเซลล์แม่ | 2026-12-25 |
| X-05 | SciPy — scipy.sparse.csgraph.dijkstra | https://docs.scipy.org/doc/scipy/reference/generated/scipy.sparse.csgraph.dijkstra.html | มีพารามิเตอร์ limit (หยุดเมื่อเกินระยะ) และ min_only (ระยะถึงต้นทางที่ใกล้ที่สุดจากหลายต้นทาง) | 2026-12-25 |
| X-06 | GitHub Docs — GitHub-hosted runners reference | https://docs.github.com/actions/reference/github-hosted-runners-reference | เครื่อง Linux มาตรฐานสำหรับ repo สาธารณะมี 4 ซีพียู หน่วยความจำ 16 GB พื้นที่ 14 GB และใช้ได้โดยไม่คิดเงิน | 2026-12-25 |

## ข้อมูลที่จะใช้คำนวณ

| แหล่ง | ผู้เผยแพร่ | สัญญาอนุญาต | สถานะ |
|---|---|---|---|
| OpenStreetMap Thailand country extract | OpenStreetMap contributors · จัดไฟล์โดย Geofabrik | ODbL 1.0 · ต้องแสดงที่มา และฐานข้อมูลที่ดัดแปลงแล้วเผยแพร่ต้องใช้สัญญาเดียวกัน | recorded |
| ขอบเขตจังหวัดที่เดโมใช้ร่วมกัน | OpenGISData-Thailand (ผู้เผยแพร่อ้างกรมการปกครอง) | CC BY 4.0 ตามที่เดโม Road บันทึก | recorded |
| ระยะทางถนน ปี 2560–2568 | สำนักงานนโยบายและแผนการขนส่งและจราจร | Open Data Common ตามถ้อยคำในแค็ตตาล็อก (ตามที่เดโม Road บันทึก) | recorded |
| H3 hexagonal hierarchical spatial index | Uber Technologies · H3 project | Apache-2.0 | recorded |
