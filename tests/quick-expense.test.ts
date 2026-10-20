import test from 'node:test';import assert from 'node:assert/strict';
import {expenseSchedule,possibleDuplicate,QuickExpenseInput,recurringStart} from '../lib/quick-expense';
import {spendingPlan} from '../lib/spending-plan';
import {State} from '../lib/finance';
const input:QuickExpenseInput={name:'Gimnasio',amount:100001,date:'2026-10-20',category:'Deporte',paymentMethod:'credit',cardId:'cmr',installments:3};
test('fixed expenses use the next safe monthly charge, while ordinary past expenses remain unchanged',()=>{
 const plan={bank:{asOf:'2026-10-19'},cycle:{closingDate:'2026-10-19'}} as State['cashPlan'];
 const cash={...input,paymentMethod:'cash' as const,installments:1,recurring:true,date:'2026-10-05'};
 assert.equal(recurringStart(cash,plan,'2026-10-20'),'2026-11-05');
 assert.equal(recurringStart({...cash,date:'2026-10-25'},plan,'2026-10-20'),'2026-10-25');
 assert.equal(recurringStart({...cash,recurring:false},plan,'2026-10-20'),'2026-10-05');
 assert.equal(recurringStart({...cash,date:'2027-01-31'},undefined,'2027-02-01'),'2027-02-28');
 assert.equal(recurringStart({...cash,date:'2026-10-05',paymentMethod:'credit'},plan,'2026-10-20',{closing:19,due:5}),'2026-11-05');
});
test('monthly fixed expenses create one template, not an installment plan',()=>{
 const cash=expenseSchedule({...input,paymentMethod:'cash',installments:1,recurring:true});assert.equal(cash.length,1);assert.equal(cash[0].recurring,true);
 const card=expenseSchedule({...input,installments:1,recurring:true},{closing:19,due:5});assert.equal(card[0].recurring,true);assert.equal(card[0].paymentDueDate,'2026-12-05');
 assert.throws(()=>expenseSchedule({...input,recurring:true},{closing:19,due:5}));
});
test('quick credit purchase conserves every peso and reserves one installment per due month',()=>{
 const rows=expenseSchedule(input,{closing:19,due:5});assert.deepEqual(rows.map(r=>r.amount),[33334,33334,33333]);assert.deepEqual(rows.map(r=>r.paymentDueDate),['2026-12-05','2027-01-05','2027-02-05']);assert.equal(rows.reduce((s,r)=>s+r.amount,0),input.amount);assert.equal(rows[2].purchaseDate,input.date);
 const data:State={salary:700000,rule:[50,30,20],auto:0,goals:[],cards:[],budgets:{},notifications:false,movements:rows.map((r,i)=>({...r,id:String(i)})),cashPlan:{bank:{name:'Banco',asOf:'2026-10-19',available:270000,ledger:null,retentions:null},cycle:{name:'CMR',closingDate:'2026-10-19',dueDate:'2026-11-05',previousBalance:0,charges:0,payments:0,estimatedDue:0,reportedDue:null,pendingReview:0},paydayRule:'last-business-day',holidays:[],calendarYear:2026}};
 const p=spendingPlan(data,'2026-11-20')!;assert.equal(p.balance,270000);assert.equal(p.afterTotal,33334);assert.equal(p.unknownCredit,0);
});
test('cash expense stays a single immediate expense and invalid quotas are rejected',()=>{assert.equal(expenseSchedule({...input,paymentMethod:'cash'},undefined).length,1);assert.throws(()=>expenseSchedule(input));assert.throws(()=>expenseSchedule({...input,installments:0},{closing:19,due:5}));assert.throws(()=>expenseSchedule({...input,amount:2},{closing:19,due:5}))});
test('duplicate hint recognizes imported monthly amounts and accent variants without matching another date',()=>{
 const rows=[{kind:'expense' as const,name:'GIMNASIO · cuota 1/3',amount:33334,date:'2026-10-20'}];assert.equal(possibleDuplicate(input,rows),true);assert.equal(possibleDuplicate({...input,date:'2026-10-21'},rows),false);assert.equal(possibleDuplicate({...input,name:'Supermercado'},rows),false);
});
