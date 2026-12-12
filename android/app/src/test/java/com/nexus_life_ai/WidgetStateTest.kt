package com.nexus_life_ai
import org.junit.Assert.*
import org.junit.Test

class WidgetStateTest {
 private fun state(signedIn:Boolean=true,enabled:Boolean=true,permitted:Boolean=true,running:Boolean=true,configured:Boolean=true,quiet:Boolean=false,pausedUntil:Long=0,silenced:Boolean=false,recording:Boolean=true,playback:Boolean=false)=WidgetState.recording(signedIn,enabled,permitted,running,configured,quiet,pausedUntil,silenced,recording,playback,1000)
 @Test fun listeningRequiresAnActualMicrophone(){assertEquals("listening",state().state);assertEquals("pause",state().action);assertEquals("starting",state(recording=false).state);assertEquals("busy",state(silenced=true).state);assertEquals("playback",state(playback=true).state)}
 @Test fun pauseAndQuietHoursWinOverServiceFlags(){assertEquals("paused",state(pausedUntil=2000).state);assertEquals("start",state(pausedUntil=2000).action);assertEquals("quiet",state(quiet=true,pausedUntil=2000).state);assertEquals("settings",state(quiet=true).action);assertEquals("schedule",state(configured=false).state)}
 @Test fun missingAccessOpensSetupRatherThanStarting(){assertEquals("record",state(signedIn=false).action);assertEquals("record",state(permitted=false).action);assertEquals("off",state(enabled=false).state);assertEquals("resume",state(running=false).state)}
 @Test fun staleSnapshotsCannotPretendToBeCurrent(){assertTrue(WidgetState.fresh(1000,2000));assertFalse(WidgetState.fresh(0,2000));assertFalse(WidgetState.fresh(3000,2000));assertFalse(WidgetState.fresh(1000,3_601_000))}
}
