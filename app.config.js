module.exports = ({ config }) => {
  const organization = process.env.SENTRY_ORG;
  const project = process.env.SENTRY_PROJECT;
  const uploadArtifacts = Boolean(
    organization && project && process.env.SENTRY_AUTH_TOKEN &&
    process.env.SENTRY_DISABLE_AUTO_UPLOAD !== 'true'
  );

  return {
    ...config,
    plugins: [
      ...config.plugins,
      ['@sentry/react-native/expo', {
        organization,
        project,
        disableAutoUpload: !uploadArtifacts,
        experimental_android: {
          enableAndroidGradlePlugin: uploadArtifacts,
          includeNativeSources: false,
        },
      }],
    ],
  };
};
