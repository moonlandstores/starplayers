import {readPractice,writePractice} from '../../practice.js';
export function getWalletBalance(fallback=0){return localStorage.getItem('user')?readPractice():fallback;}
export function setWalletBalance(nextAmount){const value=Math.max(0,Math.round((Number(nextAmount)||0)*100)/100);writePractice(value,'snake');return readPractice();}
export async function adjustWalletBalance({delta}){return setWalletBalance(getWalletBalance(0)+delta);}
