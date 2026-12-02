const { withAppBuildGradle } = require('@expo/config-plugins');

function configureReleaseSigning(source) {
  if (source.includes('PINWORK_STORE_FILE') || source.includes("signingValue('STORE_FILE')")) return source;
  const settings = `
    def uploadProperties = new Properties()
    def uploadFile = rootProject.file('../signing/upload.properties')
    if (uploadFile.exists()) uploadFile.withInputStream { uploadProperties.load(it) }
    def signingValue = { name -> System.getenv('PINWORK_' + name) ?: uploadProperties.getProperty(name) }
    def hasUploadSigning = ['STORE_FILE', 'STORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD'].every { signingValue(it) }
`;
  source=source.replace(/android\s*\{/,match=>match+settings);
  source=source.replace(/(signingConfigs\s*\{\s*debug\s*\{[^{}]*\})/,`$1
        release {
            if (hasUploadSigning) {
                storeFile rootProject.file(signingValue('STORE_FILE'))
                storePassword signingValue('STORE_PASSWORD')
                keyAlias signingValue('KEY_ALIAS')
                keyPassword signingValue('KEY_PASSWORD')
            }
        }`);
  source=source.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,'$1signingConfig signingConfigs.release');
  if (!/buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?signingConfig signingConfigs\.release/.test(source)) throw new Error('Cannot configure release signing safely');
  return source+`
gradle.taskGraph.whenReady { graph ->
    if (graph.allTasks.any { it.project == project && it.name in ['packageRelease', 'bundleRelease'] }) {
        def signing = android.signingConfigs.release
        if (!signing.storeFile || !signing.storeFile.isFile() || !signing.storePassword || !signing.keyAlias || !signing.keyPassword) {
            throw new GradleException('Private release upload signing is required. Configure PINWORK signing variables or frontend/signing/upload.properties.')
        }
    }
}
`;
}
module.exports=config=>withAppBuildGradle(config,mod=>{
  if(mod.modResults.language!=='groovy')throw new Error('Release signing requires reviewed Groovy configuration');
  mod.modResults.contents=configureReleaseSigning(mod.modResults.contents);return mod;
});
module.exports.configureReleaseSigning=configureReleaseSigning;
