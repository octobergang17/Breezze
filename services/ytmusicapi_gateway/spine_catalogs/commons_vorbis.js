/* Reviewed resolution-only mirror for the exact same open recording.
 * Source, ISRC, duration and attribution:
 * https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_~_Monkeys_Spinning_Monkeys.ogg
 * No discovery duplicate, downloaded code or stored music bytes.
 */
module.exports = {
  searchTracks() { return {tracks:[]}; },
  getTrackStreamUrl(id) {
    if(id!=="USUAN1400011")return {error:"Unknown recording"};
    return {streamUrl:"https://upload.wikimedia.org/wikipedia/commons/4/47/Kevin_MacLeod_~_Monkeys_Spinning_Monkeys.ogg",
      streamType:"progressive",track:{id,format:"ogg",mimeType:"audio/ogg"}};
  }
};
