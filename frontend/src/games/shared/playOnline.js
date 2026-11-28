import {api} from '../../practice.js';
export const lobbyStatus=game=>api('/board-live/lobby?game='+encodeURIComponent(game));
export const roomStatus=game=>api('/board-live/state?game='+encodeURIComponent(game));
export const command=(game,action,body={})=>api('/board-live/command',{game,action,...body});
export const findMatch=(game,count,size)=>command(game,'create',{mode:'online',count,size});
export const playAction=(game,room,action,body={})=>command(game,action,{code:room.code,revision:room.revision,...body});
