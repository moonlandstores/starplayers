import {command} from './playOnline.js';
export const createPrivate=(game,count,size)=>command(game,'create',{mode:'friends',count,size});
export const joinPrivate=(game,code)=>command(game,'join',{code});
export const saveFriend=(game,target)=>command(game,'addFriend',{target});
export const inviteFriend=(game,target)=>command(game,'invite',{target});
export const acceptInvite=(game,inviteId)=>command(game,'accept',{inviteId});
