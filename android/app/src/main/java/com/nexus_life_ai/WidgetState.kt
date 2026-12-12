package com.nexus_life_ai

/** Widget commands are explicit: a delayed Pause tap can never start recording. */
data class WidgetState(val state:String, val action:String) {
 companion object {
  fun recording(signedIn:Boolean, enabled:Boolean, permitted:Boolean, running:Boolean, configured:Boolean, quiet:Boolean,
    pausedUntil:Long, silenced:Boolean, recording:Boolean, playback:Boolean, now:Long):WidgetState = when {
      !signedIn -> WidgetState("connect","record")
      !permitted -> WidgetState("permission","record")
      !enabled -> WidgetState("off","start")
      !configured -> WidgetState("schedule","settings")
      quiet -> WidgetState("quiet","settings")
      pausedUntil>now -> WidgetState("paused","start")
      !running -> WidgetState("resume","start")
      playback -> WidgetState("playback","pause")
      silenced -> WidgetState("busy","pause")
      !recording -> WidgetState("starting","pause")
      else -> WidgetState("listening","pause")
    }
  fun fresh(updated:Long,now:Long)=updated>0 && now>=updated && now-updated<3_600_000
 }
}
