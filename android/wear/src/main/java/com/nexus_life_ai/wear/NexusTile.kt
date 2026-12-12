package com.nexus_life_ai.wear

import androidx.wear.tiles.TileService
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.protolayout.*
import com.google.common.util.concurrent.ListenableFuture

private class ReadyFuture<T>(private val value:T):ListenableFuture<T>{
 override fun addListener(listener:Runnable,executor:java.util.concurrent.Executor)=executor.execute(listener)
 override fun cancel(mayInterruptIfRunning:Boolean)=false
 override fun isCancelled()=false
 override fun isDone()=true
 override fun get():T=value
 override fun get(timeout:Long,unit:java.util.concurrent.TimeUnit):T=value
}

/** Private quick access: the tile never exposes meeting titles or assistant replies. */
class NexusTile:TileService(){
 override fun onTileRequest(requestParams:RequestBuilders.TileRequest):ListenableFuture<TileBuilders.Tile>{
  fun text(value:String,size:Float)=LayoutElementBuilders.Text.Builder().setText(value)
   .setFontStyle(LayoutElementBuilders.FontStyle.Builder().setSize(DimensionBuilders.sp(size)).setColor(ColorBuilders.argb(0xFFFFFFFF.toInt())).build()).build()
  fun button(id:String,label:String,page:String):LayoutElementBuilders.Box {
   val activity=ActionBuilders.AndroidActivity.Builder().setPackageName(packageName).setClassName(WatchMainActivity::class.java.name)
    .addKeyToExtraMapping("nexusPage",ActionBuilders.AndroidStringExtra.Builder().setValue(page).build()).build()
   val modifiers=ModifiersBuilders.Modifiers.Builder()
    .setClickable(ModifiersBuilders.Clickable.Builder().setId(id).setOnClick(ActionBuilders.LaunchAction.Builder().setAndroidActivity(activity).build()).build())
    .setSemantics(ModifiersBuilders.Semantics.Builder().setContentDescription(label).build())
    .setBackground(ModifiersBuilders.Background.Builder().setColor(ColorBuilders.argb(0xFF6351E7.toInt())).setCorner(ModifiersBuilders.Corner.Builder().setRadius(DimensionBuilders.dp(22f)).build()).build()).build()
   return LayoutElementBuilders.Box.Builder().setWidth(DimensionBuilders.dp(150f)).setHeight(DimensionBuilders.dp(46f)).setModifiers(modifiers).addContent(text(label,16f)).build()
  }
  val column=LayoutElementBuilders.Column.Builder().addContent(text("nexus.",24f))
   .addContent(LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(12f)).build())
   .addContent(button("record",WatchLanguage.text(this,"Listening controls","التحكم في التسجيل"),"record"))
   .addContent(LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(8f)).build())
   .addContent(button("ask",WatchLanguage.text(this,"Ask Nexus","اسأل نيكسس"),"ask")).build()
  val root=LayoutElementBuilders.Box.Builder().setWidth(DimensionBuilders.expand()).setHeight(DimensionBuilders.expand()).addContent(column).build()
  val timeline=TimelineBuilders.Timeline.Builder().addTimelineEntry(TimelineBuilders.TimelineEntry.Builder().setLayout(LayoutElementBuilders.Layout.Builder().setRoot(root).build()).build()).build()
  return ReadyFuture(TileBuilders.Tile.Builder().setResourcesVersion("1").setTileTimeline(timeline).build())
 }
 override fun onTileResourcesRequest(requestParams:RequestBuilders.ResourcesRequest)=ReadyFuture(ResourceBuilders.Resources.Builder().setVersion("1").build()) as ListenableFuture<ResourceBuilders.Resources>
}
