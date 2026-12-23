const consumerKey = "Ir2ASAZrdMHu1ShLEPL6rigiV6hUEXAY6W9tsukxrVHeKl1V";
const consumerSecret = "CVYVcyYsy4W3PiK6gxkX4itrK56bqsIZcQnLG0GSkT4p1RWxLfHNd0XDbsJAZvgu";
const baseUrl = "https://api.mtn.com/v1";

async function testDirect() {
  console.log('Testing credentials directly with MTN API...');
  console.log('Consumer Key:', consumerKey);
  console.log('Consumer Secret:', consumerSecret.substring(0, 10) + '...');
  
  try {
    const response = await fetch(`${baseUrl}/oauth/access_token?grant_type=client_credentials`, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: consumerKey,
        client_secret: consumerSecret,
      }).toString(),
    });

    const text = await response.text();
    console.log('Response Status:', response.status);
    console.log('Response Body:', text);
    
    if (response.ok) {
      const data = JSON.parse(text);
      console.log('SUCCESS! Access Token:', data.access_token?.substring(0, 20) + '...');
    } else {
      console.log('FAILED - MTN rejected the credentials');
    }
  } catch (error) {
    console.log('Network Error:', error.message);
  }
}

testDirect();