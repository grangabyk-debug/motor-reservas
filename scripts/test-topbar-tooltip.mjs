import test from "node:test";
import assert from "node:assert/strict";
import {tooltipPosition} from "../app/pms-next/components/shell/tooltipPosition.mjs";
test("tooltip sits below header and inside viewport",()=>assert.deepEqual(tooltipPosition({right:245,bottom:80,top:44},{width:138,height:26},1280,720),{left:107,top:88}));
test("tooltip flips above anchor at viewport bottom",()=>assert.deepEqual(tooltipPosition({right:1278,bottom:714,top:678},{width:138,height:26},1280,720),{left:1134,top:644}));
test("tooltip never escapes the left edge",()=>assert.equal(tooltipPosition({right:38,bottom:50,top:14},{width:180,height:30},400,600).left,8));
