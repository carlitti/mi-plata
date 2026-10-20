import test from 'node:test';import assert from 'node:assert/strict';
import {BankRow,reconciliationPreview,SavedExpense} from '../lib/reconciliation';
import {csvReview} from '../lib/csv-import';import {createHash} from 'node:crypto';
const bank:BankRow={importKey:'a'.repeat(64),name:'Gimnasio · CMR 1/3 · 10-20',amount:30000,date:'2026-11-19',kind:'expense',category:'Otros',paymentMethod:'credit',purchaseDate:'2026-10-20',statementDate:'2026-11-19',paymentDueDate:'2026-12-05',installment:1,installments:3,source:'cmr'};
const manual:SavedExpense={id:'manual',name:'Gimnasio · cuota 1/3',amount:30000,date:'2026-10-20',paymentMethod:'credit',purchaseDate:'2026-10-20',statementDate:'2026-11-19',fingerprint:'manual-hash',origin:'quick',cardRef:'cmr-plan',reconciliationStatus:'pending',installmentNumber:1,installmentCount:3};
test('exact installment links to the existing expense and never another quota or card',()=>{
 const result=reconciliationPreview([bank],[manual,{...manual,id:'second',statementDate:'2026-12-19',installmentNumber:2},{...manual,id:'other-card',cardRef:'other'}],['cmr-plan']);assert.equal(result[0].status,'auto');assert.equal(result[0].matchId,manual.id);assert.equal(result[0].candidates.length,1);
});
test('ambiguous merchants, shifted dates, changed amounts and multiple identical purchases require a decision',()=>{
 for(const row of [{...bank,amount:31000},{...bank,purchaseDate:'2026-10-21'},{...bank,name:'WEBPAY GIMNASIO'},{...bank,name:'Nombre bancario distinto'}])assert.equal(reconciliationPreview([row],[manual],['cmr-plan'])[0].status,'review');
 assert.equal(reconciliationPreview([bank],[manual,{...manual,id:'another'}],['cmr-plan'])[0].status,'review');
});
test('one manual expense cannot be automatically consumed by two bank rows; keys remain idempotent',()=>{
 const result=reconciliationPreview([bank,{...bank,importKey:'b'.repeat(64)}],[manual],['cmr-plan']);assert.ok(result.every(r=>r.status==='review'));
 assert.equal(reconciliationPreview([bank],[{...manual,importKeys:[bank.importKey]}],['cmr-plan'])[0].status,'duplicate');
 assert.equal(reconciliationPreview([bank,bank],[],['cmr-plan'])[1].status,'duplicate');
});
test('CSV credit without card identity is reviewed instead of auto-linking',()=>assert.equal(reconciliationPreview([{...bank,source:'csv'}],[manual],['cmr-plan'])[0].status,'review'));
test('CSV carries payment dates and monthly quota metadata and produces stable keys',async()=>{
 const hash=async(v:string)=>createHash('sha256').update(v).digest('hex');const source={fecha:'2026-11-19',descripcion:'Gimnasio',monto:30000,medio_pago:'credit',fecha_compra:'2026-10-20',fecha_cierre:'2026-11-19',fecha_pago:'2026-12-05',cuota:1,cuotas:3};
 const {rows,skipped}=await csvReview([source,source,{...source,fecha:'2026-02-31'}],hash);assert.equal(rows.length,1);assert.equal(skipped,2);assert.equal(rows[0].amount,30000);assert.equal(rows[0].installment,1);assert.equal(rows[0].paymentMethod,'credit');assert.equal(rows[0].importKey,(await csvReview([source],hash)).rows[0].importKey);
});
