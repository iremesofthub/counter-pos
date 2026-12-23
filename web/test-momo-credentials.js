const { readMomoConfig, requestAccessToken } = require('./src/lib/momo');

async function testCredentials() {
  console.log('Testing MoMo credentials...');
  
  const config = readMomoConfig();
  console.log('Config:', {
    configured: config.configured,
    consumerKey: config.consumerKey.substring(0, 10) + '...',
    consumerSecret: config.consumerSecret.substring(0, 10) + '...',
    baseUrl: config.baseUrl,
    countryCode: config.countryCode
  });
  
  if (!config.configured) {
    console.log('Credentials not configured!');
    return;
  }
  
  try {
    const token = await requestAccessToken(config);
    console.log('Success! Token received:', {
      accessToken: token.accessToken.substring(0, 20) + '...',
      tokenType: token.tokenType,
      expiresIn: token.expiresIn
    });
  } catch (error) {
    console.log('Error:', error.message);
    if (error.upstreamStatus) {
      console.log('Upstream status:', error.upstreamStatus);
    }
    if (error.upstreamBody) {
      console.log('Upstream body:', error.upstreamBody);
    }
  }
}

testCredentials();