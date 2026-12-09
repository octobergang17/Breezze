/* Live QA source, not a production catalog. See https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_-_Scheming_Weasel_(faster).wav for the recording and license. */
const track=Object.freeze({"id":"USUAN1100085","title":"Scheming Weasel (faster version)","artist":"Kevin MacLeod","duration":89,"format":"wav"});
module.exports={
  searchTracks(query,limit){
    const words=String(query).trim().toLowerCase().split(/\s+/);
    const searchable=(track.title+" "+track.artist+" "+track.id).toLowerCase();
    return {tracks:limit>0&&words.every(word=>word&&searchable.includes(word))?[track]:[]};
  },
  getTrackStreamUrl(id){
    if(id!==track.id)return {error:"Unknown recording"};
    return {streamUrl:"https://upload.wikimedia.org/wikipedia/commons/9/9e/Kevin_MacLeod_-_Scheming_Weasel_%28faster%29.wav",streamType:"progressive",track:{id,format:track.format,mimeType:"audio/wav"}};
  }
};
