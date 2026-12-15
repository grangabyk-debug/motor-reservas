import test from "node:test";import assert from "node:assert/strict";import{bedOptions,bedLabel,possibleBeds,serializeBeds,bookingBedPayload}from "../lib/bookingBeds.mjs";test("fixed layouts and legacy labels match inventory",()=>{assert.deepEqual(bedOptions("1 matrimonial + 1 individual",3),[{matrimonial:1,individual:1}]);assert.deepEqual(bedOptions("twins",3),[{matrimonial:0,individual:3}]);assert.deepEqual(bedOptions("MAT + TWIN",3),[{matrimonial:1,individual:1}]);assert.deepEqual(bedOptions("1 matrimonial",3),[])});test("convertible layouts remain distinct and round trip",()=>{const options=possibleBeds(2);assert.deepEqual(bedOptions(serializeBeds(options),2),options);assert.equal(bedLabel(options[0]),"1 matrimonial");assert.equal(options.length,2)});test("booking sends selected actual layout and unknown explicitly",()=>{assert.deepEqual(bookingBedPayload({rooming:{matrimonial:0,individual:3}}),{rooming:{matrimonial:0,individual:3},bed_layout_unspecified:false});assert.equal(bookingBedPayload({rooming:null}).bed_layout_unspecified,true)});
import{effectiveBedConfig,attachBedConfigs,validBedConfiguration,roomBedOptions,validRooming,chooseRooming}from"../lib/bookingBeds.mjs"
test("capacity options: double triple quadruple never exceed capacity",()=>{
 assert.deepEqual(possibleBeds(2),[{matrimonial:1,individual:0},{matrimonial:0,individual:2}]);assert.deepEqual(possibleBeds(3),[{matrimonial:1,individual:1},{matrimonial:0,individual:3}]);assert.deepEqual(possibleBeds(4),[{matrimonial:2,individual:0},{matrimonial:1,individual:2},{matrimonial:0,individual:4}])
 assert.equal(validBedConfiguration("1 matrimonial + 2 individuales",3),false);assert.equal(validBedConfiguration("1 matrimonial + 1 individual | 1 matrimonial + 2 individuales",3),false);assert.equal(validBedConfiguration("1 matrimonial + 1 individual | 3 individuales",3),true);assert.equal(validBedConfiguration("",3),true)
})
test("reservation honors override, inherited category, convertible and unknown",()=>{
 const base={id:1,room_type_id:"t",capacidad:3,bed_configuration:""},type={id:"t",bed_configuration:"1 matrimonial + 1 individual | 3 individuales"},room=attachBedConfigs([base],[type])[0]
 assert.equal(roomBedOptions(room).length,2);assert.deepEqual(chooseRooming(room,2),{matrimonial:1,individual:1});assert.deepEqual(chooseRooming(room,1,{matrimonial:0,individual:3}),{matrimonial:0,individual:3});assert.equal(validRooming(room,3,{matrimonial:1,individual:2}),false);assert.equal(validRooming(room,3,{matrimonial:0,individual:3}),true)
 const fixed=attachBedConfigs([{...base,bed_configuration:"3 individuales"}],[type])[0];assert.deepEqual(chooseRooming(fixed,3,{matrimonial:1,individual:1}),{matrimonial:0,individual:3});assert.equal(validRooming(fixed,3,{matrimonial:1,individual:1}),false);assert.deepEqual(chooseRooming(base,3),{matrimonial:0,individual:0});assert.equal(validRooming(base,3,{matrimonial:0,individual:0}),true);assert.equal(validRooming(base,4,{matrimonial:0,individual:0}),false);assert.equal(validRooming(room,0,{matrimonial:0,individual:0}),true);assert.equal(effectiveBedConfig({...base,bed_configuration:"1 matrimonial"},type),"1 matrimonial");assert.equal(roomBedOptions(attachBedConfigs([{...base,capacidad:4}],[type])[0]).length,0)
})

import{availableBedLayouts,addBedLayout,primaryBedLayout}from"../lib/bookingBeds.mjs"
test("explicit main and alternative layouts preserve physical capacity and ordering",()=>{
 const mixed={matrimonial:1,individual:1},twin={matrimonial:0,individual:3},bad={matrimonial:1,individual:2}
 assert.deepEqual(availableBedLayouts(3,[]),[mixed,twin]);assert.deepEqual(addBedLayout(3,[],bad),[])
 const first=addBedLayout(3,[],mixed);assert.deepEqual(availableBedLayouts(3,first),[twin]);assert.strictEqual(addBedLayout(3,first,mixed),first)
 const both=addBedLayout(3,first,twin);assert.deepEqual(primaryBedLayout(both,"0:3"),[twin,mixed]);assert.deepEqual(bedOptions(serializeBeds(both),3),both)
 assert.deepEqual(chooseRooming({capacidad:3,bed_configuration:serializeBeds(primaryBedLayout(both,"0:3"))},3),twin)
})

import{replaceBedLayout}from"../lib/bookingBeds.mjs"
test("editing a layout cannot create duplicate or oversized beds",()=>{const a={matrimonial:1,individual:1},b={matrimonial:0,individual:3},bad={matrimonial:1,individual:2};assert.deepEqual(replaceBedLayout(3,[a],"1:1",b),[b]);const both=[a,b];assert.strictEqual(replaceBedLayout(3,both,"1:1",b),both);assert.strictEqual(replaceBedLayout(3,both,"1:1",bad),both)})
