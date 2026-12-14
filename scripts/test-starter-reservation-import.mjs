import {test} from "node:test"
import assert from "node:assert/strict"
import {parseDelimited,suggestMapping,buildNormalizedRows,REQUIRED_IMPORT_FIELDS,normalizeNumber,uniqueSourceRooms} from "../app/pms-next/features/onboarding/importCenterParser.mjs"
test("Spanish Excel CSV template maps all required fields and preserves totals",()=>{
 const d=parseDelimited("\uFEFFreferencia externa;huésped;entrada;salida;habitación;total;moneda;estado;pagado\r\nR-1;Ana;17/12/2026;19/12/2026;101;2.420,00;ARS;confirmada;0")
 const m=suggestMapping(d.headers)
 assert.ok(REQUIRED_IMPORT_FIELDS.every(f=>m[f]))
 const n=buildNormalizedRows({rows:d.rows,mapping:m,roomMap:{"101":"12"}})[0].normalized
 assert.equal(n.external_ref,"R-1");assert.equal(n.check_in,"2026-12-17");assert.equal(n.total,"2420");assert.equal(n.room_id,"12");assert.equal(n.paid_amount,"0")
})
test("CSV quoting, limit and malformed columns are not silently discarded",()=>{
 assert.equal(parseDelimited('guest,room\n"Apellido, Nombre",101').rows[0].guest,"Apellido, Nombre")
 assert.throws(()=>parseDelimited("a;b\n"+Array.from({length:2501},()=> "1;2").join("\n")),/2500/)
 assert.throws(()=>parseDelimited("a;a\n1;2"),/únicos/)
 assert.throws(()=>parseDelimited("a;b\n1;2;3"),/columnas/)
 assert.throws(()=>parseDelimited('a;b\n"unclosed;2'),/comillas|encabezados/)
})
test("cancelled room omitted, malformed money not silently treated as zero",()=>{
 assert.deepEqual(uniqueSourceRooms([{room:"old",status:"cancelled"},{room:"101",status:"confirmed"}],{room:"room",status:"status"}),["101"])
 assert.equal(normalizeNumber("abc123"),"INVALID")
 assert.equal(normalizeNumber("1.000"),"INVALID")
 assert.equal(normalizeNumber("12,34.56"),"INVALID")
 assert.equal(normalizeNumber("USD 1,250.25"),"1250.25")
 assert.equal(normalizeNumber("$ 1.250,25"),"1250.25")
})
