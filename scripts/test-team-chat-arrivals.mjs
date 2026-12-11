import test from "node:test"
import assert from "node:assert/strict"
import {collectIncomingUnread} from "../app/pms-admin/teamChatArrivals.mjs"
const msg=(id,sender_id="vani",read_at=null)=>({id,sender_id,read_at})
test("initial unread incoming opens, own and previously read messages do not",()=>{const s=new Set();assert.deepEqual(collectIncomingUnread([msg("a"),msg("b","gabriel"),msg("c","vani","date")],"gabriel",s),["a"])})
test("closing chat does not reopen on subsequent polls until a new incoming id",()=>{const s=new Set();const rows=[msg("a")];assert.deepEqual(collectIncomingUnread(rows,"gabriel",s),["a"]);assert.deepEqual(collectIncomingUnread(rows,"gabriel",s),[]);assert.deepEqual(collectIncomingUnread([...rows,msg("b")],"gabriel",s),["b"])})
test("multiple unread messages and attachments trigger only once per message",()=>{const s=new Set();const rows=[{...msg("a"),body:"",attachment_path:"private.png"},msg("b")];assert.deepEqual(collectIncomingUnread(rows,"gabriel",s),["a","b"]);assert.deepEqual(collectIncomingUnread(rows,"gabriel",s),[])})
test("no verified user cannot produce arrivals",()=>{const s=new Set();assert.deepEqual(collectIncomingUnread([msg("a")],null,s),[]);assert.equal(s.size,0)})
