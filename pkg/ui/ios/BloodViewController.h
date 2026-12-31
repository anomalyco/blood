#import <UIKit/UIKit.h>
#include "BloodIosAbi.h"

/// Controls how `BloodViewController` sizes its surface relative to system bars.
typedef NS_ENUM(NSInteger, BloodIosLayoutMode) {
    /// Pin the surface inside the safe area and above `keyboardLayoutGuide`.
    BloodIosLayoutModeSafeArea = 0,
    /// Fill the controller view and emit `BLOOD_IOS_EV_INSETS` in points.
    BloodIosLayoutModeEdgeToEdge = 1,
};

/// One Blood window per controller. Link the app's generated BloodApp.h and
/// archive (or pass BloodIosCallbacks), this adapter, and mac/metal_mac.m.
/// Main thread only.
///
/// Edge-to-edge insets (`BLOOD_IOS_EV_INSETS`): in
/// `BloodIosLayoutModeEdgeToEdge`, the surface fills the controller's view and
/// reports `left`, `top`, `right`, `bottom`, and `keyboard_height` in points.
@interface BloodViewController : UIViewController
@property(nonatomic, readonly) BloodIosLayoutMode layoutMode;
- (instancetype)initWithSnapshotURL:(NSURL *)url;
- (instancetype)initWithCallbacks:(const BloodIosCallbacks *)callbacks
                       layoutMode:(BloodIosLayoutMode)layoutMode;
- (instancetype)initWithSnapshotURL:(NSURL *)url
                          callbacks:(const BloodIosCallbacks *)callbacks
                         layoutMode:(BloodIosLayoutMode)layoutMode;
@end
