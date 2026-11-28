export function validateWithdrawalPreview(form){
 if(form.account!==form.confirm)return 'Account numbers do not match.';
 if(form.holder!=='Demo Player'||form.account!=='000000123456'||form.ifsc!=='TEST0001234')return 'Use only the fictional details provided by Use test account.';
 const amount=Number(form.amount);
 if(!Number.isSafeInteger(amount)||amount<1||amount>100000)return 'Enter a whole sample amount between 1 and 100000.';
 return '';
}
