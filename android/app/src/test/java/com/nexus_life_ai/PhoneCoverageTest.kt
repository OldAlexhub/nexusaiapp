package com.nexus_life_ai
import com.nexus_life_ai.audio.PhoneCoverage
import org.junit.Assert.*
import org.junit.Test

class PhoneCoverageTest {
 @Test fun freshClearSpeechCanSaveWatchPower(){assertTrue(PhoneCoverage.clear(200_000,190_000,true,false,-55.0,-30.0,true))}
 @Test fun disconnectedOrFutureReportsCannotSuppressWatch(){assertFalse(PhoneCoverage.clear(200_000,70_000,true,false,-55.0,-30.0,true));assertFalse(PhoneCoverage.clear(200_000,210_000,true,false,-55.0,-30.0,true))}
 @Test fun silencedOrUnavailableMicrophoneKeepsWatchEligible(){assertFalse(PhoneCoverage.clear(200_000,190_000,true,true,-55.0,-30.0,true));assertFalse(PhoneCoverage.clear(200_000,190_000,false,false,-55.0,-30.0,true))}
 @Test fun noisyWeakOrUnknownAudioKeepsWatchEligible(){assertFalse(PhoneCoverage.clear(200_000,190_000,true,false,-20.0,-10.0,true));assertFalse(PhoneCoverage.clear(200_000,190_000,true,false,-55.0,-50.0,true));assertFalse(PhoneCoverage.clear(200_000,190_000,true,false,Double.NaN,-30.0,true))}
}
