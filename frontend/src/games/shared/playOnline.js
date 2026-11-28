import {api} from '../../practice.js';
export const lobbyStatus=game=>api('/board-live/lobby?game='+encodeURIComponent(game));
export const roomStatus=game=>api('/board-live/state?game='+encodeURIComponent(game));
export const command=(game,action,body={})=>api('/board-live/command',{game,action,...body});
export const socketCommand=(socket,game,action,body={})=>new Promise((resolve,reject)=>{
 if(!socket?.connected){reject(new Error('Live connection is reconnecting. Try again.'));return;}
 socket.timeout(6000).emit('board:command',{game,action,...body},(timeoutError,result)=>{
  if(timeoutError){reject(new Error('The live server did not respond. Try again.'));return;}
  if(!result?.ok){reject(new Error(result?.message||'Live action failed.'));return;}
  resolve(result);
 });
});
export const findMatch=(game,count,size)=>command(game,'create',{mode:'online',count,size});
export const playAction=(game,room,action,body={})=>command(game,action,{code:room.code,revision:room.revision,...body});
