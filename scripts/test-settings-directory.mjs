import test from "node:test"
import assert from "node:assert/strict"
import{groupedSettings}from"../app/pms-next/features/settings/settingsDirectoryModel.mjs"
import{SETTINGS_TAB_ITEMS}from"../app/pms-next/core/publicLaunchMenu.mjs"
test("settings directory exposes each existing allowed tab once and no new grant",()=>{const ids=groupedSettings(SETTINGS_TAB_ITEMS).flatMap(g=>g.items.map(([id])=>id));assert.deepEqual([...ids].sort(),SETTINGS_TAB_ITEMS.map(([id])=>id).sort());assert.equal(new Set(ids).size,ids.length);assert.deepEqual(groupedSettings([["roles","Roles y permisos"]]).flatMap(g=>g.items),[["roles","Roles y permisos"]])})
test("settings search is accent insensitive and group-aware",()=>{assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"politicas")[0].items[0][0],"cancellation");assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"usuarios")[0].items[0][0],"roles");assert.deepEqual(groupedSettings(SETTINGS_TAB_ITEMS,"not found"),[])})

test("settings search finds operational terms without adding hidden tabs",()=>{assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"camas")[0].items[0][0],"rooms");assert.equal(groupedSettings(SETTINGS_TAB_ITEMS,"IVA")[0].items[0][0],"taxes");assert.deepEqual(groupedSettings([["roles","Roles y permisos"]],"camas"),[])})
