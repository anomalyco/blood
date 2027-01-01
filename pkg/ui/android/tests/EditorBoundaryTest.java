package org.bloodlang.ui;

import android.content.Context;
import android.graphics.Color;
import android.view.KeyEvent;
import android.view.View;
import java.io.*;
import java.lang.reflect.*;
import java.net.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import javax.tools.*;

// Local host-JVM checks for BloodEditor session reset on detach/reattach.
// CI does not compile or run pkg/ui/android/tests/*.java.
//   javac --release 8 -Xlint:all -Xlint:-options -Xlint:-deprecation -Werror \
//     -cp "$ANDROID_JAR" -d "$OUT" \
//     pkg/ui/android/java/org/bloodlang/ui/*.java pkg/ui/android/tests/*.java
//   java -cp "$OUT:$ANDROID_JAR" org.bloodlang.ui.EditorBoundaryTest
public final class EditorBoundaryTest {
    private static final int HEADER_BYTES = 96;
    private static final int ACTION_HOLD_IME = 0x40000000, ACTION_FORWARD_ARROWS = 0x08000000;
    private static final int ACTION_TOP_INSET = 0x04000000, ACTION_SMOOTH_IME_STEP = 0x00800000;
    private static final int ACTION_BG_RGB = 0x00100000;
    private static int passed, failed;

    public static void main(String[] args) throws Exception {
        JavaCompiler javac = ToolProvider.getSystemJavaCompiler();
        if (javac == null) throw new IllegalStateException("JDK javac is required");
        Path tmp = Files.createTempDirectory("blood-editor-boundary-");
        int failures;
        try {
            Path src = tmp.resolve("src"), cls = tmp.resolve("cls");
            Files.createDirectories(cls);
            String cp = System.getProperty("java.class.path");
            List<String> cmd = new ArrayList<>(Arrays.asList(
                    "--release", "8", "-Xlint:-options", "-cp", cp, "-d", cls.toString()));
            for (String[] e : STUBS) {
                String fqn = "android." + e[0], pkg = fqn.substring(0, fqn.lastIndexOf('.'));
                Path p = src.resolve(fqn.replace('.', '/') + ".java");
                Files.createDirectories(p.getParent());
                String code = "package " + pkg + ";" + STUB_IMPORTS + e[1];
                Files.write(p, code.getBytes(StandardCharsets.UTF_8));
                cmd.add(p.toString());
            }
            int rc = javac.run(null, null, null, cmd.toArray(new String[0]));
            if (rc != 0) throw new IllegalStateException("stub javac failed: " + rc);
            List<URL> urls = new ArrayList<>(Collections.singletonList(cls.toUri().toURL()));
            for (String e : cp.split(File.pathSeparator)) {
                if (!e.isEmpty()) urls.add(new File(e).toURI().toURL());
            }
            try (URLClassLoader loader = new ChildFirstLoader(
                    urls.toArray(new URL[0]), EditorBoundaryTest.class.getClassLoader())) {
                Method run = loader.loadClass(EditorBoundaryTest.class.getName())
                        .getDeclaredMethod("runAll");
                run.setAccessible(true);
                failures = (Integer) run.invoke(null);
            }
        } finally {
            deleteTree(tmp.toFile());
        }
        if (failures != 0) System.exit(1);
    }

    static int runAll() throws Exception {
        passed = failed = 0;
        testResetSessionSilent();
        testDetachReattachResetsSession();
        System.out.println("EditorBoundaryTest: " + passed + " passed, " + failed + " failed");
        return failed;
    }

    private static void testResetSessionSilent() throws Exception {
        BloodView view = newAttachedView();
        BloodEditor ed = view.editor;
        int flags = ACTION_FORWARD_ARROWS | ACTION_SMOOTH_IME_STEP
                | ACTION_TOP_INSET | ACTION_BG_RGB;
        ed.sync(record(7L, 11L, 1, flags, "Prompt", "hello", 0xffff0000, 8f, 0x112233, 1),
                2f, null, null);
        set(ed, "drawnField", 7L);
        set(ed, "pendingDrawnField", 7L);
        set(ed, "hideImeWhileHeld", true);
        set(ed, "imeSuspendWanted", true);
        set(ed, "imeSuspended", true);
        set(ed, "lastEdit", 1000L);
        Object mode = newStub("android.view.ActionMode");
        set(ed, "activeActionMode", mode);
        // Queue a delayed submit plus a non-submit callback (as for MotionEvent recycle).
        KeyEvent enter = new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER);
        ed.onKeyDown(KeyEvent.KEYCODE_ENTER, enter);
        check(deque(ed, "pending").size() == 1, "submit queued behind recent edit");
        Runnable oldFlush = (Runnable) get(ed, "flushPending");
        check(oldFlush != null, "flushPending scheduled for queued submit");
        final boolean[] drained = {false};
        ed.afterTyping(() -> drained[0] = true);

        List<?> workerPosts = list(get(view, "worker"), "posted");
        workerPosts.clear();
        Object ime = get(ed, "ime");
        int hides = intOf(ime, "hideCalls"), focus = intOf(view, "requestFocusCount");
        int gen = intOf(ed, "pendingDrawnGen");
        ed.resetSession();

        check(workerPosts.isEmpty(), "resetSession emits zero worker events");
        check(drained[0], "resetSession drains non-submit afterTyping callbacks");
        check(intOf(ime, "hideCalls") == hides, "resetSession skips hideSoftInput");
        check(intOf(view, "requestFocusCount") == focus, "resetSession skips requestFocus");
        check(ed.fieldId() == 0L, "resetSession clears field");
        check(longOf(ed, "revision") == 0L, "resetSession clears revision");
        check(longOf(ed, "drawnField") == 0L, "resetSession clears drawnField");
        check(longOf(ed, "pendingDrawnField") == 0L, "resetSession clears pendingDrawn");
        check(intOf(ed, "pendingDrawnGen") > gen, "resetSession bumps pendingDrawnGen");
        check(ed.getVisibility() == View.GONE && !ed.hasFocus(), "resetSession hides/unfocuses");
        check("".equals(ed.getText().toString()) && ed.getHint() == null, "clears text and hint");
        check(ed.getSelectionStart() == 0 && ed.getSelectionEnd() == 0, "resets selection");
        check(!ed.forwardsArrows() && !ed.smoothsImeStep() && !ed.password(), "clears mode flags");
        check(!boolOf(ed, "hideImeWhileHeld") && !boolOf(ed, "imeSuspendWanted")
                && !boolOf(ed, "imeSuspended") && !boolOf(ed, "updating"),
                "resetSession clears IME flags and restores updating");
        check(intOf(ed, "topInsetPx") == 0 && intOf(ed, "paddingTop") == 0
                && intOf(ed, "bgColor") == 0, "resetSession clears inset and bgColor");
        check(list(ed, "ownedSpans").isEmpty() && get(ed, "lastSpanText") == null
                && deque(ed, "pending").isEmpty(), "clears spans and pending callbacks");
        check(boolOf(mode, "finished") && get(ed, "activeActionMode") == null,
                "resetSession finishes activeActionMode");
        check(get(ed, "flushPending") == null, "resetSession clears flushPending");

        ed.onKeyDown(KeyEvent.KEYCODE_ENTER, enter);
        check(workerPosts.isEmpty() && deque(ed, "pending").isEmpty(),
                "submit while field is 0 is ignored");
        Method finish = BloodEditor.class.getDeclaredMethod("finishDrawn", long.class, int.class);
        finish.setAccessible(true);
        finish.invoke(ed, Long.valueOf(7L), Integer.valueOf(gen));
        check(workerPosts.isEmpty() && longOf(ed, "drawnField") == 0L,
                "stale finishDrawn is ignored after resetSession");

        ed.sync(rec(8L, 1L, "N", "new"), 1f, null, null);
        set(ed, "lastEdit", 1000L);
        final boolean[] ran = {false};
        ed.afterTyping(() -> ran[0] = true);
        oldFlush.run();
        check(!ran[0] && deque(ed, "pending").size() == 1,
                "stale flushPending does not flush replacement session queue");
    }

    private static void testDetachReattachResetsSession() throws Exception {
        BloodView view = newAttachedView();
        BloodEditor ed = view.editor;
        Object oldWorker = get(view, "worker"), oldThread = get(view, "thread");

        ed.sync(record(1L, 5L, 2, 0, "OldHint", "alpha", 0xffff0000, 0f, 0, 0), 1f, null, null);
        check(ed.password() && ed.getVisibility() == View.VISIBLE, "session 1 installs field A");
        check(Integer.valueOf(0xffff0000).equals(get(ed.getTextCursorDrawable(), "tint")),
                "session 1 applies cursor tint");
        List<Object> oldPosts = new ArrayList<>(list(ed, "posted"));
        check(!oldPosts.isEmpty(), "session 1 queued showSoftInput");
        list(ed, "posted").clear();
        Object ime = get(ed, "ime");
        int shows = intOf(ime, "showCalls");

        ed.onDetachedFromWindow();
        view.onDetachedFromWindow();
        check(get(view, "worker") == null, "detach clears worker");
        view.onAttachedToWindow();
        ed.onAttachedToWindow();
        Object newWorker = get(view, "worker");
        check(newWorker != null && newWorker != oldWorker && get(view, "thread") == oldThread,
                "quick reattach queues new Handler on same thread");
        check(ed.fieldId() == 0L && ed.getVisibility() == View.GONE && !ed.hasFocus()
                && !ed.password() && "".equals(ed.getText().toString()) && ed.getHint() == null,
                "reattached editor starts empty and hidden");

        // Same (id, rev, kind, action) must not echo; stale showSoftInput is dropped.
        ed.sync(record(1L, 5L, 2, ACTION_HOLD_IME, "NewHint", "beta", 0, 0f, 0, 0), 1f, null, null);
        for (Object r : oldPosts) ((Runnable) r).run();
        check(intOf(ime, "showCalls") == shows, "stale showSoftInput is ignored");
        check("beta".equals(ed.getText().toString()) && "NewHint".equals(ed.getHint().toString())
                && ed.password(), "session 2 replaces identical (id, rev, kind, action)");
        check(get(ed.getTextCursorDrawable(), "tint") == null,
                "session 2 caretColor 0 clears session 1 drawable tint");

        list(ed, "posted").clear();
        ed.sync(rec(2L, 1L, "Email", "gamma"), 1f, null, null);
        check(ed.fieldId() == 2L && ed.getVisibility() == View.VISIBLE && ed.hasFocus()
                && "gamma".equals(ed.getText().toString())
                && "Email".equals(ed.getHint().toString()), "sync(B) shows field B cleanly");
        for (Object r : new ArrayList<>(list(ed, "posted"))) ((Runnable) r).run();
        check(intOf(ime, "showCalls") == shows + 1, "session 2 showSoftInput fires");

        ed.sync(null, 1f, null, null);
        check(ed.fieldId() == 0L && ed.getVisibility() == View.GONE
                && "".equals(ed.getText().toString()), "sync(null) clears field B");
    }

    private static Object newStub(String name) throws Exception {
        return Class.forName(name, true, EditorBoundaryTest.class.getClassLoader())
                .getDeclaredConstructor().newInstance();
    }
    private static BloodView newAttachedView() throws Exception {
        BloodView view = new BloodView((Context) newStub("android.content.Context"));
        set(view, "density", 1f);
        view.onAttachedToWindow();
        view.editor.onAttachedToWindow();
        return view;
    }
    private static byte[] rec(long id, long rev, String h, String v) {
        return record(id, rev, 0, 0, h, v, 0, 0f, 0, 0);
    }
    private static byte[] record(long id, long rev, int keyboard, int actionWord,
            String hint, String value, int caretColor, float topInset, int bgRgb, int spans) {
        byte[] h = hint.getBytes(StandardCharsets.UTF_8);
        byte[] v = value.getBytes(StandardCharsets.UTF_8);
        boolean inset = (actionWord & ACTION_TOP_INSET) != 0;
        boolean bg = (actionWord & ACTION_BG_RGB) != 0;
        int tail = (inset ? 4 : 0) + (bg ? 4 : 0);
        ByteBuffer b = ByteBuffer.allocate(HEADER_BYTES + h.length + v.length + spans * 16 + tail)
                .order(ByteOrder.LITTLE_ENDIAN);
        b.putLong(id).putLong(rev).putInt(v.length).putInt(v.length);
        for (int i = 0; i < 2; i++) b.putFloat(10).putFloat(20).putFloat(200).putFloat(40);
        b.putFloat(16).putFloat(20).putInt(Color.BLACK).putInt(0).putInt(keyboard);
        b.putInt(actionWord).putInt(Color.GRAY).putInt(h.length).putInt(caretColor).putInt(spans);
        b.put(h).put(v);
        int end = Math.min(1, v.length);
        for (int i = 0; i < spans; i++) b.putInt(0).putInt(end).putInt(0xff).putInt(0);
        if (inset) b.putFloat(topInset);
        if (bg) b.putInt(bgRgb);
        return b.array();
    }
    static Object get(Object t, String n) throws Exception { return field(t, n).get(t); }
    static void set(Object t, String n, Object v) throws Exception { field(t, n).set(t, v); }
    static int intOf(Object t, String n) throws Exception { return (Integer) get(t, n); }
    static long longOf(Object t, String n) throws Exception { return (Long) get(t, n); }
    static boolean boolOf(Object t, String n) throws Exception { return (Boolean) get(t, n); }
    static List<?> list(Object t, String n) throws Exception { return (List<?>) get(t, n); }
    static Deque<?> deque(Object t, String n) throws Exception { return (Deque<?>) get(t, n); }
    private static Field field(Object t, String name) throws NoSuchFieldException {
        for (Class<?> c = t.getClass(); c != null; c = c.getSuperclass()) {
            try {
                Field f = c.getDeclaredField(name);
                f.setAccessible(true);
                return f;
            } catch (NoSuchFieldException ignored) {}
        }
        throw new NoSuchFieldException(t.getClass().getName() + "." + name);
    }
    private static void check(boolean ok, String label) {
        if (ok) passed++;
        else { failed++; System.err.println("FAIL: " + label); }
    }
    private static void deleteTree(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        if (!f.delete() && f.exists()) f.deleteOnExit();
    }

    private static final class ChildFirstLoader extends URLClassLoader {
        ChildFirstLoader(URL[] urls, ClassLoader parent) { super(urls, parent); }
        @Override protected Class<?> loadClass(String name, boolean resolve)
                throws ClassNotFoundException {
            synchronized (getClassLoadingLock(name)) {
                Class<?> c = findLoadedClass(name);
                if (c == null && (name.startsWith("android.")
                        || name.startsWith("org.bloodlang.ui."))) {
                    try { c = findClass(name); } catch (ClassNotFoundException ignored) {}
                }
                if (c == null) c = super.loadClass(name, false);
                if (resolve) resolveClass(c);
                return c;
            }
        }
    }

    // Minimal non-throwing android.* runtime stubs shadowing android.jar's "Stub!" bodies.
    private static final String STUB_IMPORTS = "import android.content.Context;"
            + "import android.content.res.*;import android.graphics.*;"
            + "import android.graphics.drawable.Drawable;import android.os.*;import android.text.*;"
            + "import android.util.*;import android.view.*;import java.util.*;";
    private static final String[][] STUBS = {
        {"animation.ValueAnimator", "public class ValueAnimator{public static boolean "
         + "areAnimatorsEnabled(){return true;}}"},
        {"os.Build", "public class Build{public static class VERSION{public static final int "
         + "SDK_INT=29;}}"},
        {"os.Looper", "public class Looper{static final Looper MAIN=new Looper("
         + "Thread.currentThread());final Thread t;public Looper(Thread t){this.t=t;}public static "
         + "Looper getMainLooper(){return MAIN;}public Thread getThread(){return t;}public boolean "
         + "isCurrentThread(){return Thread.currentThread()==t;}}"},
        {"os.Handler", "public class Handler{final Looper l;public final List<Runnable> posted=new "
         + "ArrayList<>();public Handler(Looper l){this.l=l;}public static Handler createAsync("
         + "Looper l){return new Handler(l);}public Looper getLooper(){return l;}public boolean "
         + "post(Runnable r){posted.add(r);return true;}public void removeCallbacks(Runnable r){"
         + "posted.remove(r);}}"},
        {"os.HandlerThread", "public class HandlerThread extends Thread{final Looper l=new Looper("
         + "this);public HandlerThread(String n){super(n);}public void start(){}public Looper "
         + "getLooper(){return l;}}"},
        {"os.Process", "public class Process{public static int myTid(){return 1;}}"},
        {"os.SystemClock", "public class SystemClock{public static long uptimeMillis(){return "
         + "1000L;}}"},
        {"util.DisplayMetrics", "public class DisplayMetrics{public float density=1f;}"},
        {"util.TypedValue", "public class TypedValue{public static float applyDimension(int u,"
         + "float v,DisplayMetrics m){return v*m.density;}}"},
        {"content.res.Configuration", "public class Configuration{public float fontScale=1f;}"},
        {"content.res.Resources", "public class Resources{final DisplayMetrics dm=new "
         + "DisplayMetrics();final Configuration cfg=new Configuration();public DisplayMetrics "
         + "getDisplayMetrics(){return dm;}public Configuration getConfiguration(){return cfg;}}"},
        {"content.Context", "import android.view.accessibility.AccessibilityManager;import "
         + "android.view.inputmethod.InputMethodManager;public class Context{final Resources "
         + "res=new Resources();final InputMethodManager imm=new InputMethodManager();final "
         + "AccessibilityManager am=new AccessibilityManager();public Context "
         + "getApplicationContext(){return this;}public Resources getResources(){return res;}"
         + "public <T> T getSystemService(Class<T> c){if(c==InputMethodManager.class)return c.cast("
         + "imm);if(c==AccessibilityManager.class)return c.cast(am);return null;}}"},
        {"graphics.Rect", "public class Rect{public int left,top,right,bottom;public Rect(int l,"
         + "int t,int r,int b){left=l;top=t;right=r;bottom=b;}}"},
        {"graphics.Typeface", "public class Typeface{public static final Typeface SANS_SERIF=new "
         + "Typeface();public static Typeface create(Typeface f,int w,boolean i){return f;}}"},
        {"graphics.drawable.Drawable", "public class Drawable{public Integer tint;public Drawable "
         + "mutate(){return this;}public void setTint(int c){tint=Integer.valueOf(c);}public void "
         + "setTintList(ColorStateList l){if(l==null)tint=null;}}"},
        {"text.Spanned", "public interface Spanned extends CharSequence{}"},
        {"text.Spannable", "public interface Spannable extends Spanned{void setSpan(Object w,int s,"
         + "int e,int f);void removeSpan(Object w);}"},
        {"text.Editable", "public interface Editable extends Spannable{}"},
        {"text.TextUtils", "public class TextUtils{public static boolean equals(CharSequence a,"
         + "CharSequence b){return a==b||(a!=null&&b!=null&&a.toString().equals(b.toString()));}}"},
        {"text.style.ForegroundColorSpan", "public class ForegroundColorSpan{public "
         + "ForegroundColorSpan(int c){}}"},
        {"view.ActionMode", "public class ActionMode{public boolean finished;public void finish(){"
         + "finished=true;}public interface Callback{boolean onCreateActionMode(ActionMode m,Menu "
         + "u);boolean onPrepareActionMode(ActionMode m,Menu u);boolean onActionItemClicked("
         + "ActionMode m,MenuItem i);void onDestroyActionMode(ActionMode m);}}"},
        {"view.Choreographer", "public class Choreographer{static final Choreographer INST=new "
         + "Choreographer();public interface FrameCallback{void doFrame(long ns);}public static "
         + "Choreographer getInstance(){return INST;}public void removeFrameCallback(FrameCallback "
         + "c){}}"},
        {"view.KeyEvent", "public class KeyEvent{final int action,code;public KeyEvent(int a,int "
         + "c){action=a;code=c;}public int getRepeatCount(){return 0;}public boolean "
         + "isShiftPressed(){return false;}public boolean isCtrlPressed(){return false;}public "
         + "boolean isMetaPressed(){return false;}}"},
        {"view.SurfaceHolder", "public interface SurfaceHolder{interface Callback{void "
         + "surfaceCreated(SurfaceHolder h);void surfaceChanged(SurfaceHolder h,int f,int w,int "
         + "ht);void surfaceDestroyed(SurfaceHolder h);}void addCallback(Callback c);}"},
        {"view.ViewConfiguration", "public class ViewConfiguration{static final ViewConfiguration "
         + "INST=new ViewConfiguration();public static ViewConfiguration get(Context c){return "
         + "INST;}public int getScaledTouchSlop(){return 8;}public int "
         + "getScaledMinimumFlingVelocity(){return 50;}public int getScaledMaximumFlingVelocity(){"
         + "return 8000;}public static int getTapTimeout(){return 100;}}"},
        {"view.ViewTreeObserver", "public class ViewTreeObserver{public interface "
         + "OnPreDrawListener{boolean onPreDraw();}public boolean isAlive(){return true;}public "
         + "void addOnPreDrawListener(OnPreDrawListener l){}public void removeOnPreDrawListener("
         + "OnPreDrawListener l){}}"},
        {"view.View", "public class View{final Context ctx;int vis;boolean focused,attached;float "
         + "x,y;ViewGroup.LayoutParams lp;final ViewTreeObserver vto=new ViewTreeObserver();public "
         + "int paddingTop,requestFocusCount;public final List<Runnable> posted=new ArrayList<>();"
         + "public View(Context c){ctx=c;}public Context getContext(){return ctx;}public Resources "
         + "getResources(){return ctx.getResources();}public Display getDisplay(){return null;}"
         + "public View getRootView(){return this;}public View findFocus(){return "
         + "focused?this:null;}public IBinder getWindowToken(){return null;}public "
         + "ViewTreeObserver getViewTreeObserver(){return vto;}public boolean isAttachedToWindow(){"
         + "return attached;}protected void onAttachedToWindow(){attached=true;}protected void "
         + "onDetachedFromWindow(){attached=false;}public void setVisibility(int v){vis=v;}public "
         + "int getVisibility(){return vis;}public boolean hasFocus(){return focused;}public "
         + "boolean requestFocus(){focused=true;requestFocusCount++;return true;}public void "
         + "clearFocus(){focused=false;}public void setAlpha(float a){}public void setX(float v){"
         + "x=v;}public float getX(){return x;}public void setY(float v){y=v;}public float getY(){"
         + "return y;}public void setClipBounds(Rect r){}public ViewGroup.LayoutParams "
         + "getLayoutParams(){return lp;}public void setLayoutParams(ViewGroup.LayoutParams p){"
         + "lp=p;}public void setBackground(Drawable d){}public void setPadding(int l,int t,int r,"
         + "int b){paddingTop=t;}public void setImportantForAccessibility(int m){}public void "
         + "setFocusableInTouchMode(boolean b){}public void setDefaultFocusHighlightEnabled("
         + "boolean b){}public void setSaveEnabled(boolean b){}public void invalidate(){}public "
         + "boolean isLayoutRequested(){return false;}public void requestLayout(){}public void "
         + "requestApplyInsets(){}public boolean post(Runnable r){posted.add(r);return true;}"
         + "public boolean postDelayed(Runnable r,long d){posted.add(r);return true;}public "
         + "boolean removeCallbacks(Runnable r){return posted.remove(r);}}"},
        {"view.ViewGroup", "public class ViewGroup extends View{public static class LayoutParams{"
         + "public int width,height;public LayoutParams(int w,int h){width=w;height=h;}}public "
         + "ViewGroup(Context c){super(c);}public void addView(View v,int w,int h){"
         + "v.setLayoutParams(new android.widget.FrameLayout.LayoutParams(w,h));}}"},
        {"view.SurfaceView", "public class SurfaceView extends View{final SurfaceHolder h=new "
         + "SurfaceHolder(){public void addCallback(Callback c){}};public SurfaceView(Context c){"
         + "super(c);}public SurfaceHolder getHolder(){return h;}}"},
        {"view.accessibility.AccessibilityManager", "public class AccessibilityManager{public "
         + "interface AccessibilityStateChangeListener{void onAccessibilityStateChanged(boolean b);"
         + "}public boolean addAccessibilityStateChangeListener(AccessibilityStateChangeListener "
         + "l){return true;}public boolean removeAccessibilityStateChangeListener("
         + "AccessibilityStateChangeListener l){return true;}public boolean isEnabled(){return "
         + "false;}}"},
        {"view.accessibility.AccessibilityNodeProvider", "public class AccessibilityNodeProvider{"
         + "}"},
        {"view.inputmethod.BaseInputConnection", "public class BaseInputConnection{public static "
         + "void removeComposingSpans(Spannable s){}}"},
        {"view.inputmethod.InputMethodManager", "public class InputMethodManager{public int "
         + "showCalls,hideCalls,restartCalls;public boolean showSoftInput(View v,int f){"
         + "showCalls++;return true;}public boolean hideSoftInputFromWindow(IBinder t,int f){"
         + "hideCalls++;return true;}public void restartInput(View v){restartCalls++;}}"},
        {"widget.FrameLayout", "public class FrameLayout extends ViewGroup{public static class "
         + "LayoutParams extends ViewGroup.LayoutParams{public LayoutParams(int w,int h){super(w,"
         + "h);}}public FrameLayout(Context c){super(c);}}"},
        {"widget.OverScroller", "public class OverScroller{public OverScroller(Context c){}public "
         + "boolean isFinished(){return true;}public void abortAnimation(){}}"},
        {"widget.TextView", "public class TextView extends View{public interface "
         + "OnEditorActionListener{boolean onEditorAction(TextView v,int code,KeyEvent e);}"
         + "protected static final class Buf implements Editable{final String s;Buf(String s){"
         + "this.s=s;}public int length(){return s.length();}public char charAt(int i){return "
         + "s.charAt(i);}public CharSequence subSequence(int a,int b){return s.subSequence(a,b);}"
         + "public String toString(){return s;}public void setSpan(Object w,int a,int b,int f){}"
         + "public void removeSpan(Object w){}}protected Buf buf=new Buf(\"\");CharSequence hint;"
         + "protected int selStart,selEnd;int textColor,hintColor,highlight=0x440000ff;Typeface tf;"
         + "Drawable cursor=new Drawable();public TextView(Context c){super(c);}public "
         + "CharSequence getText(){return buf;}public void setText(CharSequence t){int "
         + "b=buf.length();String s=t==null?\"\":t.toString();buf=new Buf(s);selStart=selEnd=0;"
         + "onTextChanged(buf,0,b,s.length());onSelectionChanged(0,0);}public CharSequence getHint("
         + "){return hint;}public void setHint(CharSequence h){hint=h;}public int "
         + "getSelectionStart(){return selStart;}public int getSelectionEnd(){return selEnd;}"
         + "public void setMinWidth(int v){}public void setMinHeight(int v){}public void "
         + "setIncludeFontPadding(boolean b){}public void setOnEditorActionListener("
         + "OnEditorActionListener l){}public void setCustomSelectionActionModeCallback("
         + "ActionMode.Callback c){}public void setCustomInsertionActionModeCallback("
         + "ActionMode.Callback c){}public void setSingleLine(boolean b){}public void setInputType("
         + "int t){}public void setImeOptions(int o){}public void setGravity(int g){}public void "
         + "setTypeface(Typeface t){tf=t;}public void setTextSize(int u,float s){}public void "
         + "setLineHeight(int h){}public void setTextColor(int c){textColor=c;}public int "
         + "getCurrentTextColor(){return textColor;}public void setHintTextColor(int c){"
         + "hintColor=c;}public int getCurrentHintTextColor(){return hintColor;}public void "
         + "setCursorVisible(boolean b){}public int getHighlightColor(){return highlight;}public "
         + "void setHighlightColor(int c){highlight=c;}public Drawable getTextCursorDrawable(){"
         + "return cursor;}public void setTextCursorDrawable(Drawable d){cursor=d;}public Drawable "
         + "getTextSelectHandle(){return null;}public Drawable getTextSelectHandleLeft(){return "
         + "null;}public Drawable getTextSelectHandleRight(){return null;}protected void "
         + "onTextChanged(CharSequence t,int s,int b,int c){}protected void onSelectionChanged(int "
         + "s,int e){}}"},
        {"widget.EditText", "public class EditText extends TextView{public EditText(Context c){"
         + "super(c);}public Editable getText(){return buf;}public void setSelection(int a,int b){"
         + "selStart=a;selEnd=b;onSelectionChanged(a,b);}}"},
    };
}
