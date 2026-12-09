/* Live QA source, not a production catalog. See https://commons.wikimedia.org/wiki/File:Broken_Hands_Improvisation.ogg for the recording and license. */
const track=Object.freeze({"id":"broken-hands-improvisation","title":"Broken Hands Improvisation","artist":"Thomas Brunkard","duration":163,"format":"ogg"});
module.exports={
  searchTracks(query,limit){
    const words=String(query).trim().toLowerCase().split(/\s+/);
    const searchable=(track.title+" "+track.artist+" "+track.id).toLowerCase();
    return {tracks:limit>0&&words.every(word=>word&&searchable.includes(word))?[track]:[]};
  },
  getTrackStreamUrl(id){
    if(id!==track.id)return {error:"Unknown recording"};
    return {streamUrl:"https://upload.wikimedia.org/wikipedia/commons/7/7c/Broken_Hands_Improvisation.ogg",streamType:"progressive",track:{id,format:track.format,mimeType:"audio/ogg"}};
  }
};
