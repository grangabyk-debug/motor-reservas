import test from "node:test";
import assert from "node:assert/strict";
import {canReplyToThread,createConversationRequest} from "../app/pms-next/features/support/supportInteraction.mjs";
test("only existing open support conversations allow replies",()=>{
 for(const status of ["open","waiting_support","waiting_hotel"])assert.equal(canReplyToThread({id:1,status}),true);
 for(const status of ["closed","resolved","unknown",undefined])assert.equal(canReplyToThread({id:1,status}),false);
 assert.equal(canReplyToThread(null),false);assert.equal(canReplyToThread({status:"open"}),false);
});
test("changing conversation invalidates stale responses",()=>{
 const request=createConversationRequest(),first=request.begin(),second=request.begin();
 assert.equal(request.current(first),false);assert.equal(request.current(second),true);
 request.invalidate();assert.equal(request.current(second),false);
 const third=request.begin();assert.equal(request.current(third),true);
});
