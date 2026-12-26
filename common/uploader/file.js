import Uploader from "./base";
import {getFileAttributes, resolveFileType} from "../upload-helper";
import UploaderFile from "./struct/upload-file";

export class FromFileUploader extends Uploader {
  constructor(props) {
    super(props)
  }

  chooseImage (options) {
    return new Promise((resolve, reject) => {
      uni.chooseImage({
        sizeType: ['original'],
        extension: options.extension,
        success: (res) => {
          resolve(res.tempFiles)
        },
        fail: (e) => {
          reject(e)
        }
      })
    })
  }

  chooseVideo (options) {
    return new Promise((resolve, reject) => {
      uni.chooseVideo({
        compressed: false,
        extension: options.extension,
        success: (res) => {
          resolve([
            {
              name: (res.tempFile && res.tempFile.name) || 'unknown',
              type: (res.tempFile && res.tempFile.type) || '',
              path: res.tempFilePath,
              duration: res.duration,
              size: res.size,
              height: res.height,
              width: res.width,
            }
          ])
        },
        fail: (e) => {
          reject(e)
        }
      })
    })
  }

  chooseAll (options) {
    return new Promise((resolve, reject) => {
      uni.chooseFile({
        type: 'all',
        // #ifdef H5
        // Web 默认只返回前 100 项，实际并发数由上传队列控制。
        count: Number.MAX_SAFE_INTEGER,
        // #endif
        extension: options.extension,
        success: (res) => {
          resolve(res.tempFiles)
        },
        fail: (e) => {
          reject(e)
        }
      })
    })
  }

  chooseFiles (options) {
    // H5 的 chooseVideo 只允许单选，统一按扩展名筛选并支持多选。
    // #ifndef H5
    if (options.type === 'image') return this.chooseImage(options)
    if (options.type === 'video') return this.chooseVideo(options)
    // #endif
    return this.chooseAll(options)
  }

  async chooseFileAndUpload (options) {
    const {onChooseFile, success, fail} = options
    return this.chooseFiles(options).then(files => {
      return this.add(files)
    }).then(() => {
      typeof onChooseFile === 'function' && onChooseFile(
        this.waitUploadFiles
      )
      return this.upload()
    }).then(success).catch(fail)
  }

  async normalizeFiles (files) {
    const newFiles = []
    for (const file of files) {
      const {mediaType, fileType} = resolveFileType(file)
      newFiles.push(new UploaderFile({
        uploadId: file.uploadId,
        name: file.name,
        originUrl: file.path,
        thumbUrl: file.path,
        size: file.size,
        mediaType,
        fileType,
        attributes: await getFileAttributes(file, mediaType)
      }))
    }
    return newFiles
  }
}
