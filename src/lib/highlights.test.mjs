import test from 'node:test'
import assert from 'node:assert/strict'
import {highlights} from './highlights.js'
import {getPredictionPoints, getUsedCredits} from './scoring.js'
const members=['a','b','c'].map(uid=>({uid,lockedInEarly:true}))
const pick={uid:'a',tier:'wildcard',text:'Album',status:'hit',loneWolf:true}
test('unique bonus is one point on hits only',()=>{
 for(const [tier,pts] of [['safe',2],['bold',4],['wildcard',6]]){
 assert.equal(getPredictionPoints({...pick,tier},3),pts)
 }
 for(const status of ['pending','missed'])assert.equal(getPredictionPoints({...pick,status},3),0)
 assert.equal(getPredictionPoints({...pick,loneWolf:false},3),5)
})
test('vetoes refund and remove points, punts and bonuses',()=>{
 const veto={...pick,vetoUids:['b','c']}
 const {rows,awards}=highlights(members,[veto],-1)
 assert.equal(rows[0].total,0)
 assert.equal(getUsedCredits([veto],'a',3),0)
 assert.deepEqual(awards.map(a=>a.title),['Captain Obvious'])
})
test('shared awards, outstanding potential and recap use the same scoring',()=>{
 const {rows,awards}=highlights(members,[pick,{...pick,uid:'b'},{...pick,uid:'c',status:'pending'}],-1)
 assert.equal(awards.find(a=>a.title==='The Oracle').winners.length,2)
 assert.equal(rows[2].unearned,5)
 assert.equal(rows[0].punt,'Album')
 assert.equal(rows[0].total,6)
})
