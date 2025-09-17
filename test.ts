var ijson = require('i-json');

var parser = ijson.createParser();

// update the parser with the next piece of JSON buffer.
// This call will typically be issued from a 'data' event handler
parser.update({
    "test": "value"
});

// retrieve the result
var obj = parser.result();