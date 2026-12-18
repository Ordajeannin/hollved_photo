// production config
var path = require('path');
var MiniCssExtractPlugin = require('mini-css-extract-plugin');
var MinimizerPlugin = require('minimizer-webpack-plugin');

module.exports = {
  mode: 'production',

  // The installed webpack default minifier produced an empty React root.
  // Use the explicit Terser implementation and keep this covered by static tests.
  optimization: { minimizer: [new MinimizerPlugin({
    minify: MinimizerPlugin.terserMinify,
    minimizerOptions: { compress: false }
  })] },

  entry: './src/main',

  output: {
    path: path.join(__dirname, 'build'),
    filename: 'app.js'
  },

  module: {
    rules: [{
      test: /\.jsx?$/,
      exclude: /node_modules/,
      use: 'babel-loader'
    }, {
      test: /\.less$/,
      use: [MiniCssExtractPlugin.loader, 'css-loader', 'less-loader']
    }, {
      test: /\.(woff2?|eot|ttf|otf|svg)$/,
      type: 'asset/resource'
    }]
  },

  plugins: [
    new MiniCssExtractPlugin({ filename: 'styles.css' })
  ],

  resolve: {
    extensions: ['.js', '.jsx']
  }
};
