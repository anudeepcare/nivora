"""Add a simulator-only UI test target to the isolated fixture copy."""
from pathlib import Path
import shutil, xml.etree.ElementTree as ET
def install(folder, *, scroll=False):
    review = Path(__file__).resolve().parent
    project = folder/'Auryn.xcodeproj'
    pbx = project/'project.pbxproj'
    text = pbx.read_text()
    assert 'struct ReviewApp: App' in (folder/'Auryn/AurynApp.swift').read_text()
    shutil.copy2(review/'NavigationTests.swift',folder/'NavigationTests.swift')
    config = '''
        CODE_SIGN_STYLE = Automatic;
        GENERATE_INFOPLIST_FILE = YES;
        PRODUCT_BUNDLE_IDENTIFIER = com.auryninvest.companion.simtests;
        PRODUCT_NAME = "$(TARGET_NAME)";
        SWIFT_VERSION = 5.0;
        TEST_TARGET_NAME = Auryn;
        TARGETED_DEVICE_FAMILY = "1,2";
        SUPPORTED_PLATFORMS = iphonesimulator;
    '''
    if scroll:
        config += 'SWIFT_ACTIVE_COMPILATION_CONDITIONS = "$(inherited) AURYN_SCROLL_METRICS";\n'
    objects = '''
    BBAA00000000000000000001 = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = NavigationTests.swift; sourceTree = "<group>";};
    BBAA00000000000000000002 = {isa = PBXFileReference; explicitFileType = wrapper.cfbundle; path = NavigationTests.xctest; sourceTree = BUILT_PRODUCTS_DIR;};
    BBAA00000000000000000003 = {isa = PBXBuildFile; fileRef = BBAA00000000000000000001;};
    BBAA00000000000000000004 = {isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (BBAA00000000000000000003,); runOnlyForDeploymentPostprocessing = 0;};
    BBAA00000000000000000005 = {isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;};
    BBAA00000000000000000006 = {isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0;};
    BBAA00000000000000000007 = {isa = PBXContainerItemProxy; containerPortal = A60000000000000000000001; proxyType = 1; remoteGlobalIDString = A6000000000000000000001B; remoteInfo = Auryn;};
    BBAA00000000000000000008 = {isa = PBXTargetDependency; target = A6000000000000000000001B; targetProxy = BBAA00000000000000000007;};
    BBAA00000000000000000009 = {isa = XCBuildConfiguration; name = Debug; buildSettings = {CONFIG};};
    BBAA0000000000000000000A = {isa = XCBuildConfiguration; name = Release; buildSettings = {CONFIG};};
    BBAA0000000000000000000B = {isa = XCConfigurationList; buildConfigurations = (BBAA00000000000000000009,BBAA0000000000000000000A,); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release;};
    BBAA0000000000000000000C = {isa = PBXNativeTarget; name = NavigationTests; productName = NavigationTests; productType = "com.apple.product-type.bundle.ui-testing"; productReference = BBAA00000000000000000002; buildConfigurationList = BBAA0000000000000000000B; buildPhases = (BBAA00000000000000000004,BBAA00000000000000000005,BBAA00000000000000000006,); buildRules = (); dependencies = (BBAA00000000000000000008,);};
    '''.replace('CONFIG',config)
    for key,extra in [('objects = {',objects),('children = ("A60000000000000000000003"',', BBAA00000000000000000001'),('children = ("A60000000000000000000009"',', BBAA00000000000000000002'),('targets = ("A6000000000000000000001B"',', BBAA0000000000000000000C')]:
        if text.count(key)!=1: raise RuntimeError('Project changed at '+key)
        text=text.replace(key,key+extra)
    pbx.write_text(text)
    scheme=project/'xcshareddata/xcschemes/AURYN Production.xcscheme'
    tree=ET.parse(scheme)
    if scroll:
        tree.find('TestAction').set('buildConfiguration', 'Release')
    def link(node):
        ET.SubElement(node,'BuildableReference',BuildableIdentifier='primary',BlueprintIdentifier='BBAA0000000000000000000C',
                      BuildableName='NavigationTests.xctest',BlueprintName='NavigationTests',ReferencedContainer='container:Auryn.xcodeproj')
    entries=tree.find('BuildAction/BuildActionEntries')
    link(ET.SubElement(entries,'BuildActionEntry',buildForTesting='YES',buildForRunning='NO',buildForProfiling='NO',buildForArchiving='NO',buildForAnalyzing='NO'))
    tests=ET.SubElement(tree.find('TestAction'),'Testables')
    link(ET.SubElement(tests,'TestableReference',skipped='NO',parallelizable='NO'))
    tree.write(scheme,encoding='utf-8',xml_declaration=True)
