/* Webpack 5 + Babel config cho DNU Tools (React thuần, cấu trúc kiểu Create React App).
 * - Dev:   npm start      -> webpack-dev-server (port 3000)
 * - Build: npm run build  -> thư mục build/
 * publicPath 'auto' giúp bundle chạy được ở cả root (Vercel) lẫn sub-path (GitHub Pages /ToolsWebAppDNU/).
 */
const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

module.exports = (env, argv) => {
  const isProd = argv.mode === 'production';
  return {
    entry: path.resolve(__dirname, 'src/index.jsx'),
    output: {
      path: path.resolve(__dirname, 'build'),
      filename: isProd ? 'static/js/[name].[contenthash:8].js' : 'static/js/[name].js',
      chunkFilename: isProd ? 'static/js/[name].[contenthash:8].chunk.js' : 'static/js/[name].chunk.js',
      assetModuleFilename: 'static/media/[name].[hash:8][ext]',
      publicPath: 'auto',
      clean: true
    },
    resolve: { extensions: ['.js', '.jsx'] },
    devtool: isProd ? false : 'eval-cheap-module-source-map',
    module: {
      rules: [
        {
          test: /\.(js|jsx)$/,
          exclude: /node_modules/,
          use: {
            loader: 'babel-loader',
            options: {
              envName: isProd ? 'production' : 'development',
              presets: [
                ['@babel/preset-env', { targets: 'defaults' }],
                ['@babel/preset-react', { runtime: 'automatic', development: !isProd }]
              ]
            }
          }
        },
        {
          test: /\.css$/,
          use: [isProd ? MiniCssExtractPlugin.loader : 'style-loader', 'css-loader']
        },
        {
          test: /\.(png|jpe?g|gif|svg|webp|woff2?|ttf|mp3|wav|mp4)$/i,
          type: 'asset/resource'
        }
      ]
    },
    plugins: [
      new HtmlWebpackPlugin({
        template: path.resolve(__dirname, 'public/index.html'),
        favicon: path.resolve(__dirname, 'public/favicon.svg')
      }),
      new CopyWebpackPlugin({
        patterns: [
          {
            from: 'public',
            globOptions: { ignore: ['**/index.html', '**/favicon.svg'] },
            noErrorOnMissing: true
          }
        ]
      }),
      ...(isProd ? [new MiniCssExtractPlugin({ filename: 'static/css/[name].[contenthash:8].css' })] : [])
    ],
    performance: { hints: false },
    devServer: {
      port: 3000,
      host: '0.0.0.0',
      historyApiFallback: true,
      hot: true,
      allowedHosts: 'all',
      static: { directory: path.resolve(__dirname, 'public') }
    }
  };
};
