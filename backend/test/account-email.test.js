'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {accountEmail}=require('../account-email');
const origin='https://example.com';
const data={id:'1234567',token:'abc_DEF-123',kind:'setup'};
test('activation contains logo, same reset destination, and expiration in both formats',()=>{
 const mail=accountEmail(data,origin);
 assert.match(mail.subject,/activate/);
 assert.ok(mail.text.includes(`${origin}/reset#token=abc_DEF-123&id=1234567`));
 assert.ok(mail.html.includes(`${origin}/reset#token=abc_DEF-123&amp;id=1234567`));
 assert.ok(mail.html.includes(`${origin}/images/logo.png`));
 assert.match(mail.text,/30 minutes/);assert.match(mail.html,/30 minutes/);
});
test('reset email changes wording and escapes user input',()=>{
 const mail=accountEmail({...data,kind:'reset',id:'<script>'},origin);
 assert.match(mail.subject,/reset/);assert.ok(mail.html.includes('&lt;script&gt;'));assert.ok(!mail.html.includes('<script>'));
});
test('rejects unexpected email type and non-origin URLs',()=>{
 assert.throws(()=>accountEmail({...data,kind:'bad'},origin));
 assert.throws(()=>accountEmail(data,'https://example.com/path'));
 assert.throws(()=>accountEmail(data,'javascript:alert(1)'));
});
